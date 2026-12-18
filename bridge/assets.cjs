'use strict';
// Clients use numeric identifiers. File paths and offsets never come from
// arbitrary HTTP paths. Only the installed game's active data archives qualify.
const {readFileSync,openSync,readSync,readdirSync,lstatSync,closeSync}=require('node:fs');
const {join,resolve}=require('node:path');
const {createHash}=require('node:crypto');
const base=join(__dirname,'..');
const game=join(base,'local/game');
const app=join(base,'config');
const out=process.env.SWG_WASM_OUTPUT?resolve(process.env.SWG_WASM_OUTPUT):join(base,'cache/candidate');
const tocs=Array.from({length:4},(_,i)=>'sku'+i+'_client.toc');
const names=new Set(['disable_wayfar_dearic_snow.tre','swgsource_3.0.tre']);
for(const f of tocs){
  const p=join(game,f),fd=openSync(p,'r');
  try{
    const head=Buffer.alloc(36);readSync(fd,head);
    if(head.toString('latin1',0,8)!==' COT1000'||head.readUInt32LE(32)>65536)throw Error('Unexpected archive index '+f);
    const files=Buffer.alloc(head.readUInt32LE(32));
    if(readSync(fd,files)!==files.length)throw Error('Incomplete archive index '+f);
    for(const n of files.toString('latin1').split('\0')){
      if(!n)continue;
      if(!/^[a-z0-9][a-z0-9_ .-]*\.tre$/i.test(n))throw Error('Invalid name in '+f);
      names.add(n.toLowerCase());
    }
  }finally{closeSync(fd)}
}
const archives=[...names].sort().map((name,id)=>{
  const file=join(game,name);
  const stat=lstatSync(file);
  if(!stat.isFile()||stat.size>0x7fffffff)throw Error('Invalid archive '+name);
  return {name,id,file,size:stat.size,mtime:stat.mtimeMs};
});
const packages=new Map(archives.map(r=>[r.name,r]));
const version=createHash('sha256').update(JSON.stringify(archives.map(({name,size,mtime})=>[name,size,mtime]))).digest('hex').slice(0,16);
const manifest=archives.map(({id,name,size})=>({id,name,size}));
// The installed client includes a small set of patches outside its TREs,
// including replacement UI definitions, translations and object CRC tables.
// Never scan the installation root for extra user files, follow symlinks,
// include profiles, or let a request select any of the source paths.
const types={
  appearance:['apt','flr','lod','msh','swh'],clientdata:['cdf'],customization:['iff'],
  datatables:['iff'],misc:['iff'],object:['iff'],shader:['sht'],string:['stf'],
  texture:['dds'],ui:['inc','ui']
};
function overrides(){
  const entries=[];
  const add=(file,path)=>{
    const s=lstatSync(file);
    if(!s.isFile()||s.size>16*1024*1024)throw Error('Unexpected loose game asset '+path);
    entries.push(['/game/'+path.toLowerCase(),readFileSync(file)]);
  };
  const walk=(folder,ext)=>{
    const dir=join(game,folder);
    if(!lstatSync(dir).isDirectory())throw Error('Expected asset directory '+folder);
    for(const item of readdirSync(dir,{withFileTypes:true})){
      if(!/^[a-z0-9_][a-z0-9_.-]*$/i.test(item.name))continue;
      const path=folder+'/'+item.name;
      if(item.isDirectory())walk(path,ext);
      else if(item.isFile()&&ext.includes(item.name.split('.').at(-1).toLowerCase()))add(join(game,path),path);
    }
  };
  for(const [folder,ext] of Object.entries(types))walk(folder,ext);
  add(join(game,'defaultLights.iff'),'defaultLights.iff');
  return entries.sort(([a],[b])=>a<b?-1:a>b?1:0);
}
const cfg={
  'client.cfg':readFileSync(join(game,'client.cfg')),
  'live.cfg':readFileSync(join(game,'live.cfg')),
  'preload.cfg':readFileSync(join(game,'preload.cfg')),
  'login.cfg':readFileSync(join(app,'login.cfg')),
  'options.cfg':readFileSync(join(app,'options.cfg')),
  'user.cfg':Buffer.from(readFileSync(join(app,'user.cfg'),'utf8')+
    '\r\n[SharedFile]\r\n    enableAsynchronousLoader=0\r\n[SharedNetwork]\r\n    useNetworkThread=0\r\n    useTcp=0\r\n[ClientGame]\r\n    preloadWorldSnapshot=0\r\n[ClientDirectInput]\r\n    enableForceFeedback=0\r\n')
};
function initialFiles(){
  const files=Object.entries(cfg).map(([name,data])=>['/game/'+name,data]);
  files.push(...tocs.map(name=>['/game/'+name,readFileSync(join(game,name))]));
  files.push(...overrides());
  const vs=readFileSync(join(out,'vertex.pack'));
  for(let i=0;i<vs.length;){
    const n=vs.readUInt32LE(i),s=vs.readUInt32LE(i+4);i+=8;
    const path=vs.toString('utf8',i,i+n);i+=n;
    if(!path.startsWith('/vs/vertex_program/')||path.includes('..'))throw Error('Invalid shader path');
    files.push([path,vs.subarray(i,i+s)]);i+=s;
  }
  return files;
}
function readPackage(name,start,length){
  const r=packages.get(name);
  if(!r||start<0||length<0||start+length>r.size)throw Error('Invalid package range '+JSON.stringify({name,start,length}));
  r.fd??=openSync(r.file,'r');
  const data=Buffer.allocUnsafe(length);
  if(readSync(r.fd,data,0,length,start)!==length)throw Error('Short archive read');
  return data;
}
module.exports={base,game,app,out,tocs,archives,packages,manifest,version,cfg,overrides,initialFiles,readPackage};
