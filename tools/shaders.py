import re,sys,struct,json,collections,os
from pathlib import Path
from archives import index,read,root
directory=Path((root/'cache/build-dir').read_text().strip())/'shader'
def inputs():
    sources={n:read(*e).decode('latin1').replace('\r','').replace('\0','') for n,e in index(r'^(vertex_program|shared_program)/.*\.(vsh|inc)$').items()}
    def include(text,level=0):
        assert level<10
        def replace(m):
            path=m[1].replace('\\','/').lower().removeprefix('../../')
            return include(sources[path],level+1)+'\n'
        return re.sub(r'^\s*#\s*include\s*["<]([^">]+)[">].*?$',replace,text,flags=re.M)
    programs=[]
    with (directory/'inputs').open('wb')as f:
        for name,s in sorted(sources.items()):
            if not name.endswith('.vsh'):continue
            hlsl=s.startswith('//hlsl')
            assert hlsl or s.startswith('//asm')
            base=('' if hlsl else 'v')+'TextureCoordinateSet'
            if hlsl:base='textureCoordinateSet'
            tags=[]
            text=s.replace('\\\n',' ').split('\n',1)[1].lstrip()
            while text.startswith('#define'):
                define,text=text.split('\n',1)
                ident=define.split()[1]
                if ident.startswith(base):tags.append(ident[len(base):])
                text=text.lstrip()
            assert len(tags)<=8
            defs=[f'#define {base}{tag} {base}{i}' for i,tag in enumerate(tags)]
            if tags:
                if hlsl:
                    body=' '.join(f'float{4 if tag=="DOT3" else 2} textureCoordinateSet{i} : TEXCOORD{i} : register(v{7+i});'for i,tag in enumerate(tags))
                    defs.append(f'#define DECLARE_textureCoordinateSets {body}')
                else:defs.append(f'#define maxTextureCoordinate {len(tags)-1}')
            if name=="vertex_program/procedural_clouds.vsh":defs.append("#define cUserConstant cUserConstant0")
            if not hlsl:defs.append('#define TARGET vs_2_0')
            code=('\n'.join(defs)+'\n'+include(text)+'\n').replace('\n','\r\n').encode('latin1')
            f.write(('H' if hlsl else 'A').encode()+name.encode()+b'\n'+struct.pack('<I',len(code))+code)
            programs.append([name,tags])
    (directory/'programs.json').write_text(json.dumps(programs))
    print('Prepared',len(programs),'vertex programs',collections.Counter(len(p[1])for p in programs))
def outputs():
    programs=json.loads((directory/'programs.json').read_text())
    packed=bytearray()
    with (directory/'outputs').open('rb')as f:
        for name,tags in programs:
            size,=struct.unpack('<I',f.read(4))
            data=f.read(size)
            if not size:raise ValueError(name)
            if len(data)!=size or size%4 or data[-4:]!=b'\xff\xff\0\0':raise ValueError(name)
            path=('/vs/'+name+'.bin').encode()
            packed+=struct.pack('<2I',len(path),size)+path+data
        assert not f.read(1)
    output=Path(os.environ.get('SWG_WASM_OUTPUT',root/'cache/candidate'))
    output.mkdir(parents=True,exist_ok=True)
    (output/'vertex.pack').write_bytes(packed)
    print(len(programs),'programs',len(packed),'bytes')
if __name__=='__main__':(inputs if sys.argv[1]=='inputs' else outputs)()
