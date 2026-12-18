"""Apply only reviewed, deterministic source edits to the generated copy."""
import sys, json, os, re, collections
from pathlib import Path
file=Path('tools/edits.json')
edits=json.loads(file.read_text()) if file.exists() else {}
def transform(f,s):
    for old,new in edits.get(f,[]):
        s=s.replace(old,new)
    return s
if __name__=='__main__':
    root=Path(Path('cache/build-dir').read_text().strip())
    changed=set()
    def add(f,before,after):
        p=root/'s'/f
        if not p.is_file():raise FileNotFoundError(str(p))
        text=p.read_bytes().decode('utf-8','surrogateescape')
        times=text.count(before)
        if not times:
            if after not in text:print('Missing',f,before[:82])
            return
        if [before,after] in edits.get(f,[]):return
        edits.setdefault(f,[]).append([before,after])
        p.write_bytes(text.replace(before,after).encode('utf-8','surrogateescape'))
        changed.add(f)
    if sys.argv[1]=='manual':
        for name,old,new in json.load(sys.stdin):
            paths=[p for p in (root/'s').rglob(name) if p.is_file() and ('/src/' in str(p) or '/external/' in str(p))] if '/' not in name else [root/'s'/name]
            if len(paths)!=1:
                paths=[p for p in paths if '/include/public/' not in str(p) and '/include/private/' not in str(p)]
                if len(paths)!=1:print('Ambiguous filename',name,[str(p.relative_to(root/'s')) for p in paths][:5]);continue
            f=str(paths[0].relative_to(root/'s'))
            if old=='@top':
                old=paths[0].read_bytes().decode('utf-8','surrogateescape').splitlines()[0]+'\n'
                new=new+'\n'+old
            add(f,old,new)
    else:
        lines=collections.defaultdict(set)
        for log in sys.argv[1:]:
            for line in (root/log).read_text(errors='replace').splitlines():
                m=re.match(r'fix-it:"s/(.+)":\{(\d+):(\d+)-(\d+):(\d+)\}:"(.*?)"',line)
                if not m or m[6] not in ('typename ','template<> ','Archive::ByteStream','Archive::ReadIterator','template '):continue
                f=os.path.normpath(m[1])
                if m[2]!=m[4] or f.startswith('..'):continue
                lines[f,int(m[2])-1].add((int(m[3])-1,int(m[5])-1,m[6]))
        for (f,i),fixes in lines.items():
            p=root/'s'/f
            if not p.is_file():continue
            contents=p.read_bytes().decode('utf-8','surrogateescape').split('\n')
            if i>=len(contents):continue
            old=contents[i]
            new=old
            for a,b,sub in sorted(fixes,reverse=True):
                if sub in new and new[a:a+len(sub)]==sub:continue
                if sub.startswith('Archive::') and old[a:b]!=sub[9:]:continue
                if sub.startswith('template<>') and '::' not in old:continue
                new=new[:a]+sub+new[b:]
            if old!=new:add(f,'\n'+old+'\n','\n'+new+'\n')
    file.write_text(json.dumps(edits,indent=1,sort_keys=True)+'\n')
    print('Updated',len(changed),'files,',len(edits),'with stored corrections')
