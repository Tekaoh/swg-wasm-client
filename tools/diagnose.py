import collections,pathlib,os,re,sys
b=pathlib.Path(pathlib.Path('cache/build-dir').read_text().strip())
name=sys.argv[1] if len(sys.argv)>1 else 'all'
data=(b/name).read_text(errors='replace')
failures=collections.Counter()
failed_files={}
by_file=collections.defaultdict(list)
prev='?'
for l in data.splitlines():
    if l.startswith('FAILED: '):prev=l.split()[1]
    m=re.match(r'([^:]+):(\d+):(\d+): (?:fatal )?error: (.+)',l)
    if not m:continue
    src=os.path.normpath(m[1])
    e=src.split('/')[-1]+':'+m[2]+': '+m[4]
    failures[e]+=1
    failed_files.setdefault(prev,e)
    by_file[prev].append(e)
print(len(failed_files),'failed of',len(re.findall('^\\[',data,flags=re.M)),'attempted;',len(list((b/'obj').glob('*.o'))),'objects on disk')
if len(sys.argv)>2:
    for fn,errs in by_file.items():
        if re.search(sys.argv[2],fn):print(fn,' | '.join(errs)[:540])
else:
    for e,n in collections.Counter(failed_files.values()).most_common(60):print(n,e[:184])
