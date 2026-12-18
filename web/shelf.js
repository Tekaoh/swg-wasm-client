'use strict';
// All synchronous misses occur in the game worker. The renderer and page
// remain responsive while the native file layer waits for a game asset.
class ArchiveShelf {
  constructor(manifest,startup,show){
    this.packages=new Map(manifest.archives.map(a=>[a.name,{...a,spans:[]}]));
    this.version=manifest.version;
    this.cache=new Map();this.cacheBytes=0;
    this.misses=0;this.bytes=0;this.reads=0;this.show=show;
    this.trace=null;
    this.zones=manifest.zones||{};
    this.terrain='';this.zoneBytes=0;
    this.add(startup);
  }
  add(buffer,local=false){
    const view=new DataView(buffer),entries=[...this.packages.values()];
    const spans=[];
    let p=0;
    const u=()=>{const x=view.getUint32(p,true);p+=4;return x};
    for(let count=u();count>0;--count){
      const a=entries[u()],start=u(),n=u();
      if(!a||!n||start+n>a.size)throw Error('Invalid archive index');
      spans.push([a,{start,end:start+n,data:new Uint8Array(buffer,p,n),local}]);
      p+=n;
    }
    if(p!==buffer.byteLength)throw Error('Incomplete startup pack');
    for(const [a,span] of spans)a.spans.push(span);
    this.reindex();
  }
  reindex(){
    for(const a of this.packages.values()){
      a.spans.sort((a,b)=>a.start-b.start||a.end-b.end);
      let farthest=0;
      for(const span of a.spans)span.limit=farthest=Math.max(farthest,span.end);
    }
  }
  enterTerrain(file,fetchPack){
    const name=/^(?:terrain\/)?([a-z0-9_]+)(?:\.trn)?$/.exec(file.toLowerCase().replaceAll('\\','/'))?.[1]||'';
    if(this.terrain===name)return;
    if(this.zoneBytes){
      // Drop the last planet's references without disturbing the game's
      // memory, shared data, or the browser's regular HTTP cache.
      for(const a of this.packages.values())a.spans=a.spans.filter(s=>!s.local);
      this.reindex();
    }
    this.terrain=name;this.zoneBytes=0;
    const list=this.zones[name];
    if(!Array.isArray(list)||!fetchPack)return;
    for(const entry of list){
      if(entry.bytes+this.zoneBytes>96*1024*1024)break;
      try{
        const buffer=fetchPack(entry);
        if(!buffer||buffer.byteLength!==entry.bytes)continue;
        this.add(buffer,true);this.zoneBytes+=buffer.byteLength;
      }catch{
        // Optional: the native file reader can retrieve every range directly.
      }
    }
  }
  read(name,start,size){
    const a=this.packages.get(name),end=start+size;
    if(!a||start<0||size<0||end>a.size)throw Error('Invalid game asset range');
    if(!size)return new Uint8Array();
    this.reads++;
    if(this.trace)this.trace.push([a.id,start,size]);
    const spans=a.spans;
    let lo=0,hi=spans.length;
    while(lo<hi){
      const i=(lo+hi)>>>1;
      if(spans[i].start<=start)lo=i+1;else hi=i;
    }
    while(lo&&spans[lo-1].limit>=end){
      const hit=spans[--lo];
      if(hit.end>=end)return hit.data.subarray(start-hit.start,end-hit.start);
    }
    // Aligned ranges keep the browser's own HTTP cache useful across visits.
    const page=65536,cap=8388608;
    const first=Math.floor(start/page)*page;
    if(end-first>cap){
      const dest=new Uint8Array(size);
      for(let i=0;i<size;i+=cap/2)dest.set(this.read(name,start+i,Math.min(cap/2,size-i)),i);
      return dest;
    }
    const n=Math.min(a.size-first,Math.ceil((end-first)/page)*page);
    const key=a.id+':'+first;
    let chunk=this.cache.get(key);
    if(chunk){
      this.cache.delete(key);this.cacheBytes-=chunk.length;
      if(first+chunk.length<end)chunk=null;
    }
    if(!chunk){
      for(let attempt=0;attempt<3;attempt++){
        const xhr=new XMLHttpRequest();
        xhr.open('GET','/wasm/files/'+this.version+'/'+a.id+'/'+first+'/'+n,false);
        xhr.responseType='arraybuffer';
        try{xhr.send()}catch{if(attempt<2)continue}
        if(xhr.status===200&&xhr.response?.byteLength===n){
          chunk=new Uint8Array(xhr.response);break;
        }
        if(attempt===2||xhr.status>=400&&xhr.status<500)
          throw Error('Game archive unavailable ('+a.id+', '+xhr.status+')');
      }
      ++this.misses;this.bytes+=n;
      if((this.misses%50)===0)this.show?.(this.misses,this.bytes);
    }
    this.cache.set(key,chunk);this.cacheBytes+=chunk.length;
    while(this.cacheBytes>128*1024*1024){
      const oldest=this.cache.keys().next().value;
      this.cacheBytes-=this.cache.get(oldest).length;this.cache.delete(oldest);
    }
    return chunk.subarray(start-first,end-first);
  }
}
function mountFiles(FS,buffer){
  const decoder=new TextDecoder(),view=new DataView(buffer);
  const dirs=new Set();
  let p=0;
  const u=()=>{const n=view.getUint32(p,true);p+=4;return n};
  for(let i=u();i>0;--i){
    const n=u(),s=u(),name=decoder.decode(new Uint8Array(buffer,p,n));
    p+=n;
    const dir=name.slice(0,name.lastIndexOf('/'));
    if(!dirs.has(dir)){FS.mkdirTree(dir);dirs.add(dir)}
    FS.writeFile(name,new Uint8Array(buffer,p,s));p+=s;
  }
  if(p!==buffer.byteLength)throw Error('Invalid game file bundle');
  FS.chdir('/game');
}
