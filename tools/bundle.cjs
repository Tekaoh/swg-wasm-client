// Bootstrap includes only data ranges used by the game in an offline cold
// start. The network bridge never serves arbitrary filesystem paths.
const {join}=require('node:path');
const {readFileSync,writeFileSync,existsSync,renameSync,mkdirSync,readdirSync}=require('node:fs');
const {gzipSync}=require('node:zlib');
const {createHash}=require('node:crypto');
process.env.SWG_WASM_OUTPUT||='cache/candidate';
const a=require('../bridge/assets.cjs');
const tmp=readFileSync('cache/build-dir','utf8').trim();
const hash=b=>createHash('sha256').update(b).digest('hex').slice(0,20);
const words=(...xs)=>{const b=Buffer.alloc(4*xs.length);xs.forEach((x,i)=>b.writeUInt32LE(x,4*i));return b;};
function atomic(path,data){
  writeFileSync(path+'.new',data,{mode:0o600});
  renameSync(path+'.new',path);
}
function bundle(path,data,gzip){
  const file=join(a.out,path);
  const key=hash(data);
  if(!existsSync(file+'.key')||readFileSync(file+'.key','utf8')!==key||!existsSync(file)||(gzip&&!existsSync(file+'.gz'))){
    if(gzip)atomic(file+'.gz',gzipSync(data,{level:5}));
    atomic(file,data);atomic(file+'.key',key);
  }
  console.log(path,data.length,key);
  return {path,key,bytes:data.length,gzip};
}
function ranges(traces,skip=[]){
  const byId=new Map();
  const covered=new Map();
  // Look for a single covering span in either an initial or common pack.
  for(const row of skip){
    if(!covered.has(row[0]))covered.set(row[0],[]);
    covered.get(row[0]).push(row);
  }
  for(const [id,rows] of covered){
    let end=-1;
    covered.set(id,rows.sort((a,b)=>a[1]-b[1]).filter(r=>{
      if(r[2]<=end)return false;
      end=r[2];return true;
    }));
  }
  for(const path of traces){
    const requests=Array.isArray(path)?path:JSON.parse(readFileSync(path,'utf8'));
    for(const row of requests){
      const [id,pos,n]=row;
      if(!Number.isInteger(id)||!Number.isInteger(pos)||!Number.isInteger(n)||
        !a.archives[id]||pos<0||n<=0||pos+n>a.archives[id].size)throw Error('Bad archive trace '+row);
      const packed=covered.get(id);
      if(packed){
        let lo=0,hi=packed.length;
        while(lo<hi){
          const mid=(lo+hi)>>>1;
          if(packed[mid][1]<=pos)lo=mid+1;else hi=mid;
        }
        if(lo>0&&packed[lo-1][2]>=pos+n)continue;
      }
      if(!byId.has(id))byId.set(id,[]);
      byId.get(id).push([id,pos,pos+n]);
    }
  }
  const result=[];
  for(const id of [...byId.keys()].sort((x,y)=>x-y)){
    for(const [_,s,e] of byId.get(id).sort((x,y)=>x[1]-y[1])){
      const prev=result[result.length-1];
      if(prev&&prev[0]===id&&s<=prev[2]+128)prev[2]=Math.max(e,prev[2]);
      else result.push([id,s,e]);
    }
  }
  return result;
}
function packedRanges(prefix,assets,limit,covered=[]){
  assets.sort((a,b)=>(a[2]-a[1])-(b[2]-b[1]));
  const packs=[];
  let chunk=[],bytes=4;
  function flush(){
    if(!chunk.length)return;
    const name=prefix+String.fromCharCode(97+packs.length)+'.bin';
    packs.push(bundle(name,makePack(chunk),false));
    covered.push(...chunk);
    chunk=[];bytes=4;
  }
  for(const row of assets){
    const n=row[2]-row[1]+12;
    if(bytes+n>16*1024*1024)flush();
    if(packs.length===limit||n+4>16*1024*1024)break;
    chunk.push(row);bytes+=n;
  }
  flush();return packs;
}
function warmPacks(initial){
  // These plans contain sorted archive numbers, offsets and lengths only.
  // Do not embed captured game traffic, gameplay data or profiles.
  const args=process.argv.slice(2);
  const visits=args.filter(s=>s.startsWith('--visit=')).map(s=>s.slice(8));
  const zoneDirs=args.filter(s=>s.startsWith('--zones=')).map(s=>s.slice(8));
  const moreDirs=args.filter(s=>s.startsWith('--extend-zones=')).map(s=>s.slice(15));
  const extend=moreDirs.length>0;
  if(extend){
    if(zoneDirs.length||visits.length)throw Error('Extend existing packs separately from replacing them');
    zoneDirs.push(...moreDirs);
  }
  const key=hash(JSON.stringify(a.manifest));
  const file='areas-'+key+'.json';
  const saved=['cache/'+file,'build/'+file].find(existsSync);
  const plan=saved?JSON.parse(readFileSync(saved,'utf8')):{common:[],planets:{}};
  const compact=rows=>rows.map(([id,s,e])=>[id,s,e-s]);
  if(visits.length)plan.common=compact(ranges(visits,initial));
  const covered=initial.slice();
  const additional=packedRanges('area',ranges([plan.common],initial),4,covered);
  if(zoneDirs.length){
    // Only append previously unrepresented terrain files when extending.
    // Existing content hashes and the browser caches keyed by them stay valid.
    const byName=new Map(),planets=extend?{...plan.planets}:{};
    for(const zoneDir of zoneDirs)for(const name of readdirSync(zoneDir).sort()){
      const id=/^([a-z][a-z0-9_]{0,29})-reads\.json$/.exec(name)?.[1];
      if(!id||!existsSync(join(zoneDir,id+'.json')))continue;
      if(Object.hasOwn(planets,id))continue;
      const report=JSON.parse(readFileSync(join(zoneDir,id+'.json'),'utf8'));
      if(!report.ready||report.scene!==id.replace(/_[0-9][^_]*$/,'')||
          (report.requested&&!report.requested.includes('terrain/'+id+'.trn')))
        throw Error('Unexpected terrain trace '+id);
      if(!byName.has(id))byName.set(id,[]);
      byName.get(id).push(join(zoneDir,name));
    }
    for(const [id,files] of byName){
      // Keep the city's login path first if a large planet exceeds the cap.
      const priority=ranges(id==='tatooine'?[files[0],plan.common]:[files[0]],covered);
      const extra=ranges(files.slice(1),[...covered,...priority]);
      const max=90*1024*1024;
      let size=priority.reduce((s,r)=>s+r[2]-r[1]+12,0);
      const chosen=extra.sort((a,b)=>(a[2]-a[1])-(b[2]-b[1])).filter(r=>{
        const n=r[2]-r[1]+12;
        if(size+n>max)return false;
        size+=n;return true;
      });
      planets[id]=compact([...priority,...chosen]);
    }
    plan.planets=planets;
  }
  if(visits.length||zoneDirs.length)atomic('cache/'+file,JSON.stringify(plan));
  const zones={};
  // Mos Eisley is the server's default arrival area. Keep the largest
  // assets out of the login download and fetch them on arrival instead.
  for(const [id,list] of Object.entries({tatooine:[],...plan.planets})){
    if(!/^[a-z][a-z0-9_]{0,29}$/.test(id))throw Error('Bad terrain name');
    const rows=ranges(id==='tatooine'?[list,plan.common]:[list],covered);
    const packs=packedRanges('zone_'+id+'_',rows,6);
    if(packs.length)zones[id]=packs;
  }
  return {additional,zones};
}
function makePack(rows){
  const parts=[words(rows.length)];
  for(const [id,start,end] of rows){
    parts.push(words(id,start,end-start),a.readPackage(a.archives[id].name,start,end-start));
  }
  return Buffer.concat(parts);
}
let meta;
if(process.argv.includes('--wasm')){
  meta=JSON.parse(readFileSync(join(a.out,'manifest.json'),'utf8'));
  if(meta.version!==a.version)throw Error('Archive set changed, regenerate full bootstrap');
}else{
  const entries=a.initialFiles();
  const parts=[words(entries.length)];
  for(const [name,bytes] of entries)parts.push(words(Buffer.byteLength(name),bytes.length),Buffer.from(name),bytes);
  const core=bundle('core.bin',Buffer.concat(parts),true);
  const initial=ranges([join(tmp,'startup.json')]);
  const startup=bundle('startup.bin',makePack(initial),false);
  meta={version:a.version,archives:a.manifest,core,startup,...warmPacks(initial)};
}
meta.wasm=bundle('swg.wasm',readFileSync(join(a.out,'swg.wasm')),true);
meta.loader=bundle('swg.js',readFileSync(join(a.out,'swg.js')),true);
const clips=join(a.out,'cliplist.json');
meta.movies=existsSync(clips)?JSON.parse(readFileSync(clips,'utf8')).map(({signature,...entry})=>entry):[];
mkdirSync(join(a.out,'web'),{recursive:true,mode:0o700});
meta.pages={};
for(const [file,path] of require('../bridge/pages.cjs')){
  const source=readFileSync(path);
  meta.pages[file]=hash(source);
  atomic(join(a.out,'web',file),source);
}
atomic(join(a.out,'manifest.json'),JSON.stringify(meta));
