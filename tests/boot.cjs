// Private smoke test for the actual browser binary. The client filesystem
// uses MEMFS and reads only whitelisted asset packages. No network by default.
const {writeFileSync,readFileSync,mkdirSync}=require('node:fs');
const {join}=require('node:path');
const assets=require('../bridge/assets.cjs');
const build=require(join(assets.out,'swg.js'));
const logdir=process.env.DEBUG_ROOT||'logs';
const start=performance.now();
const log=(...args)=>console.log(Math.round(performance.now()-start),...args);
const trace=[];
const frames=Number(process.env.FRAMES??6);
let total=0,draws=0,frame=-1,mod;
const reads=(name,offset,n)=>{
  const r=assets.packages.get(name);
  trace.push([r.id,offset,n]);
  total+=n;
  if(process.env.VERBOSE&&trace.length<160)log('read',name,offset,n);
  return assets.readPackage(name,offset,n);
};
function drawFrame(data){
  ++draws;
  if(process.env.SAVE_FRAMES)writeFileSync(join(logdir,'draw'+draws+'.bin'),new Uint8Array(data));
  if(draws<10||draws%30==0)log('draw',draws,frame,data.byteLength,new Uint32Array(data).slice(0,5));
}
(async()=>{
  log('Assets',assets.manifest.length,'archives',assets.version);
  mod=await build({print:log,printErr:log,packages:assets.packages,readPackage:reads,drawFrame});
  const {FS}=mod;
  for(const [p,b]of assets.initialFiles()){
    FS.mkdirTree(p.slice(0,p.lastIndexOf('/')));
    FS.writeFile(p,b);
  }
  FS.chdir('/game');
  if(process.env.EXTRA)FS.writeFile('/game/user.cfg',FS.readFile('/game/user.cfg',{encoding:'utf8'})+'\n'+process.env.EXTRA+'\n');
  log('Booting');
  const ok=mod._webInit();
  log('init',ok);
  if(!ok)throw Error('webInit returned false');
  for(frame=0;frame<frames;++frame){
    const result=mod._webFrame();
    if(!result)throw Error('Client stopped during frame '+frame);
    if(process.env.DELAY)await new Promise(r=>setTimeout(r,Number(process.env.DELAY)));
  }
  if(!draws)throw Error('No frames submitted');
})().catch(e=>{console.error('Failure',e.stack||e);process.exitCode=1;}).finally(()=>{
  log('Stats',{draws,reads:trace.length,bytes:total,heap:mod?.HEAPU8?.length,last:trace.slice(-4)});
  if(trace.length)writeFileSync(join(logdir,'startup.json'),JSON.stringify(trace));
});
