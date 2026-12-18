// Replay only read offsets, with a mock HTTP transport. This estimates the
// transfer cost and request count for empty browser caches without gameplay.
const {join}=require('node:path');
const {readFileSync,readdirSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const {out}=require('../bridge/assets.cjs');
const meta=JSON.parse(readFileSync(join(out,'manifest.json')));
const dir=join(readFileSync('cache/build-dir','utf8').trim(),'terrain');
class XHR {
  open(method,url){this.n=+url.split('/').at(-1)}
  send(){this.status=200;this.response=new ArrayBuffer(this.n)}
}
const Shelf=runInNewContext(readFileSync('web/shelf.js','utf8')+'\nArchiveShelf',{XMLHttpRequest:XHR});
function read(entry){
  const b=readFileSync(join(out,entry.path));
  return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
}
const shelf=new Shelf(meta,read(meta.startup));
for(const entry of meta.additional||[])shelf.add(read(entry));
console.log('Source\t\tRequests\tMB read\tUnique MB\tPacked MB');
const cases=process.argv.slice(2);
if(!cases.length)cases.push(...readdirSync(dir).filter(f=>f.endsWith('-reads.json')).map(f=>join(dir,f)));
for(const file of cases){
  const label=file.split('/').at(-1).split('.')[0].replace('-reads','');
  const reads=JSON.parse(readFileSync(file));
  const byName=new Map(),names=meta.archives.map(a=>a.name);
  shelf.cache.clear();shelf.cacheBytes=shelf.misses=shelf.reads=shelf.bytes=0;
  const terrain=label==='zoneFinal'||label==='lanrun'||label==='zoneCity'?'tatooine':label;
  const packs=meta.zones?.[terrain]||[];
  shelf.enterTerrain(terrain,read);
  for(const [id,pos,n] of reads){
    const before=shelf.misses;
    shelf.read(names[id],pos,n);
    if(shelf.misses>before){
      if(!byName.has(id))byName.set(id,[]);
      byName.get(id).push([pos,pos+n]);
    }
  }
  let unique=0;
  for(const list of byName.values()){
    let previous=-1;
    for(const [s,e] of list.sort((a,b)=>a[0]-b[0])){
      unique+=Math.max(0,e-Math.max(previous,s));
      previous=Math.max(previous,e);
    }
  }
  console.log(label.padEnd(18),(''+shelf.misses).padStart(6),'\t'+(shelf.bytes/1e6).toFixed(1),'\t'+(unique/1e6).toFixed(1),'\t\t'+(packs.reduce((n,p)=>n+p.bytes,0)/1e6).toFixed(1));
}
