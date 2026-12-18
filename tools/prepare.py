"""Build a private, case-correct source tree from the actual Win32 projects."""
import os, sys, re, collections, hashlib
from pathlib import Path
from xml.etree import ElementTree as ET
root=Path(__file__).resolve().parent.parent
os.chdir(root)
original=Path('local/client-tools/src')
build=Path(Path('cache/build-dir').read_text().strip())
if not build.is_dir():raise RuntimeError('Run build/setup.sh first')
sys.dont_write_bytecode=True
from adapt import adapt
from fixes import transform

def update(file,data):
    if type(data)==str:data=data.encode()
    if file.is_file() and file.read_bytes()==data:return
    file.parent.mkdir(parents=True,exist_ok=True)
    file.write_bytes(data)

def clean(s):
    return os.path.normpath(s.replace('\\','/')).lstrip('/')
allfiles={}
alldirs={}
for parent,dnames,fnames in os.walk(original):
    d=str(Path(parent).relative_to(original))
    alldirs[d.lower()]=d
    for f in fnames:
        rel=d+'/'+f
        allfiles[rel.lower()]=rel
projects={Path(p).stem:p for p in allfiles.values() if p.endswith('.vcxproj')}
wanted='''archive clientAnimation clientAudio clientDirectInput clientGame clientGraphics clientObject clientParticle clientSkeletalAnimation clientTerrain clientTextureRenderer clientUserInterface crypto fileInterface localization localizationArchive sharedCollision sharedCommandParser sharedCompression sharedFile sharedFoundation sharedFractal sharedGame sharedImage sharedInputMap sharedIoWin sharedLog sharedMath sharedMemoryManager sharedMessageDispatch sharedNetwork sharedNetworkMessages sharedObject sharedPathfinding sharedRandom sharedRegex sharedSkillSystem sharedSwitcher sharedSynchronization sharedTerrain sharedThread sharedUtility sharedXml swgClientUserInterface swgSharedNetworkMessages swgSharedUtility udplibrary ui unicode unicodeArchive sharedDebug zlib dpvs SwgClient Direct3d9_vsps'''.split()
skipped=set('''OsNewDel MemoryManagerHook FirstSwgClient WinMain'''.split())
srcs={}
includes=['external/3rd/library/zlib-1.2.3','external/3rd/library/dpvs/interface','external/3rd/library/dpvs/implementation/include']
for project in wanted:
    p=projects[project]
    directory=os.path.dirname(p)
    xml=ET.parse(original/p)
    for node in xml.iter():
        if node.tag.endswith('ItemDefinitionGroup') and 'Release' in str(node.attrib):
            inc=node.findtext('{*}ClCompile/{*}AdditionalIncludeDirectories','')
            for relative in inc.split(';'):
                k=clean(directory+'/'+relative).lower()
                if 'stlport' in k or 'directx9' in k or 'platformsdk' in k or 'boost' in k or '%' in k:continue
                if k in alldirs and alldirs[k] not in includes:includes.append(alldirs[k])
        if not node.tag.endswith('ClCompile') or not node.get('Include'):continue
        if any('Release' in str(el.attrib) and el.text=='true' and el.tag.endswith('ExcludedFromBuild') for el in node):continue
        rel=clean(directory+'/'+node.get('Include'))
        file=allfiles.get(rel.lower())
        if not file:
            print('Missing source',rel)
            continue
        stem=Path(file).stem
        if stem in skipped or stem.startswith('First') or stem=='_precompile':continue
        srcs[file]=project
for k,d in alldirs.items():
    if k.endswith(('/include/private','/include/public')) and d not in includes and not k.startswith('external/3rd'):includes.append(d)
dirs=tuple(d.lower()+'/' for d in includes)
excluded=set()
if (root/'tools/omit.txt').exists():
    excluded={l.strip().split('#')[0].strip() for l in (root/'tools/omit.txt').read_text().splitlines()}
srcs={f:p for f,p in srcs.items() if f not in excluded and Path(f).stem not in excluded and '@'+p not in excluded}
# Header lookup in the generated tree follows the project's own visual C++ include roots.
dep_re=re.compile(r'^([ \t]*#[ \t]*include[ \t]*)(["<])([^">\n]+)[">]',re.M)
def resolve(path,name):
    raw=name.replace('\\','/')
    low=raw.lower()
    path=path.lower()
    if low in ['windows.h','wtypes.h','winsock.h','winsock2.h','d3d9.h','d3dx9.h','d3dx9math.h','dinput.h','ddraw.h','mmsystem.h','dsound.h','d3d9types.h','d3d9caps.h','tchar.h']:return None
    if low.startswith(('/','c:','d:')):return None
    key=os.path.normpath(os.path.dirname(path)+'/'+low)
    if key in allfiles:return allfiles[key]
    if low.startswith('..'):
        key=os.path.normpath(os.path.dirname(os.path.dirname(path))+'/'+low)
        return allfiles.get(key)
    for base in dirs:
        key=base+low
        if key in allfiles:return allfiles[key]
    return None

def adapt_file(f,data):
    def canonical(m):
        name=m[3]
        rel=resolve(f,name)
        if rel and rel in allowed:
            return m[1]+'"'+rel+'"'
        name=name.replace('\\','/')
        return m[1]+'<'+name+'>'
    return dep_re.sub(canonical,adapt(f,data))
allowed={f for k,f in allfiles.items() if k.endswith(('.h','.hpp','.hxx','.inl','.ipp','.def','.inc','.tpp','.cpp','.c','.cc','.i','.tbl','.h.in')) and (
    (k.startswith(('engine/','game/','external/ours/')) and '/application/' not in k)
    or '/application/swgclient/' in k or '/application/direct3d9/' in k
    or k.startswith(tuple('external/3rd/library/'+a+'/' for a in 'libeverquesttcg libmozilla pcre dpvs ui zlib-1.2.3 udplibrary trackir vivox libjpeg dimm lcdui lcdui_src'.split()))
)}
allowed.update(srcs)
# Cache the expensive 8k file translation, regenerating only changed files.
cache=build/'translated'
inputs=['tools/prepare.py','tools/adapt.py','tools/edits.json','tools/fixes.py',
        'tools/vertex.inc','tools/omit.txt']
digest=hashlib.sha256()
for source in inputs:digest.update((root/source).read_bytes())
for source in sorted(allowed):
    st=(original/source).stat()
    digest.update(f'{source}:{st.st_size}:{st.st_mtime_ns}\n'.encode())
for inc in includes:digest.update((inc+'\n').encode())
changes=digest.hexdigest()
if not cache.exists() or cache.read_text()!=changes or len(sys.argv)>1:
    for f in sorted(allowed):
        if len(sys.argv)>1 and not any(x in f for x in sys.argv[1:]):continue
        raw=(original/f).read_bytes().decode('utf-8-sig',errors='surrogateescape').replace('\r\n','\n')
        text=transform(f,adapt_file(f,raw))
        update(build/'s'/f,text.encode('utf-8',errors='surrogateescape'))
    if len(sys.argv)==1:update(cache,changes)

cmn='-DNDEBUG -DDEBUG_LEVEL=0 -D_ITERATOR_DEBUG_LEVEL=0 -D_CRT_SECURE_NO_DEPRECATE=1 -I/work/include -I/work/src -I/b/dx -I/work/native -Is '+ ' '.join('-Is/'+d for d in includes if ' ' not in d)
flags='-std=c++14 -fno-operator-names -fdelayed-template-parsing -fdiagnostics-parseable-fixits -O1 -w -fms-extensions -fno-strict-aliasing -fno-threadsafe-statics -fwasm-exceptions -ferror-limit=8 -fcolor-diagnostics -fno-color-diagnostics -fno-delete-null-pointer-checks'
optimization=os.getenv('SWG_OPTIMIZE','2')
if optimization not in ('1','2','3','s'):raise ValueError('Invalid SWG_OPTIMIZE')
flags=flags.replace('-O1','-O'+optimization)
update(build/'cppflags.rsp',flags+' '+cmn+'\n')
update(build/'cflags.rsp','-O2 -w '+cmn+'\n')
ninja='''ninja_required_version = 1.7
rule pch
  command = /work/tools/compile.sh cpp -x c++-header $in -o $out -MD -MF $out.d
  depfile = $out.d
  deps = gcc
  description = PCH
rule cpp
  command = /work/tools/compile.sh cpp -include-pch compat.pch $defines -c $in -o $out -MD -MF $out.d
  depfile = $out.d
  deps = gcc
  description = CXX $in
rule c
  command = /work/tools/compile.sh c -c $in -o $out -MD -MF $out.d
  depfile = $out.d
  deps = gcc
  description = CC $in
build compat.pch: pch /work/include/compat.h | cppflags.rsp /work/tools/compile.sh
'''
obj={}
groups=collections.defaultdict(list)
for f,p in [*sorted(srcs.items()),*(('/work/src/'+f.name,'port')for f in sorted((root/'src').glob('*.cpp')))]:
    key=p+'_'+Path(f).stem
    if key in obj:key+='_'+str(len(obj))
    o='obj/'+key+'.o'
    obj[key]=(o,f)
    groups[p].append(o)
    file=f if f.startswith('/')else 's/'+f
    if f.endswith('.c'): ninja+=f'build {o}: c {file} | cflags.rsp /work/tools/compile.sh\n'
    else:
        ninja+=f'build {o}: cpp {file} | compat.pch\n'
        if p=='Direct3d9_vsps':ninja+='  defines = -DVSPS=1 -DDIRECT3D9_EXPORTS=1\n'
for p,items in groups.items():ninja+=f'build {p}: phony '+ ' '.join(items)+'\n'
ninja+='build all: phony '+' '.join(groups.keys())+'\ndefault all\n'
update(build/'build.ninja',ninja)
update(build/'objects.rsp','\n'.join(o for o,_ in obj.values())+'\n')
update(build/'list.tsv','\n'.join(o+'\t'+f for o,f in obj.values())+'\n')
print(f'Generated {len(obj)} translation units from {len(groups)} projects')
