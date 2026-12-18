// Optional cross-browser check. Start a disposable Firefox profile on a
// private Weston display. The test only opens the login screen.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {existsSync,mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import http from 'node:http';
import {setTimeout as pause} from 'node:timers/promises';
import {serveWasm,attachWasm} from '../bridge/server.mjs';

const temp=mkdtempSync('/tmp/swg-firefox-');
const profile=join(temp,'profile');
mkdirSync(profile);
const name='wayland-swg';
const env={...process.env,HOME:temp,MOZ_NO_REMOTE:'1',MOZ_ENABLE_WAYLAND:'1',
  XDG_RUNTIME_DIR:temp,XDG_CACHE_HOME:temp,XDG_CONFIG_HOME:temp,WAYLAND_DISPLAY:name,
  LIBGL_ALWAYS_SOFTWARE:'1',LP_NUM_THREADS:'3',GDK_BACKEND:'wayland',MOZ_CRASHREPORTER_DISABLE:'1'};
for(const key of ['DISPLAY','DBUS_SESSION_BUS_ADDRESS','XAUTHORITY','MOZ_HEADLESS'])delete env[key];
const settings={
  'browser.shell.checkDefaultBrowser':false,'browser.startup.page':0,
  'browser.aboutwelcome.enabled':false,'browser.startup.homepage_override.mstone':'ignore',
  'datareporting.policy.dataSubmissionEnabled':false,'datareporting.healthreport.uploadEnabled':false,
  'browser.newtabpage.enabled':false,'network.captive-portal-service.enabled':false,
  'network.connectivity-service.enabled':false,'browser.startup.firstrunSkipsHomepage':false,
  'network.proxy.type':1,'network.proxy.no_proxies_on':'localhost,127.0.0.1',
  'network.proxy.http':'127.0.0.1','network.proxy.http_port':1,
  'network.proxy.ssl':'127.0.0.1','network.proxy.ssl_port':1,
  'webgl.force-enabled':true,'browser.sessionstore.resume_from_crash':false
};
writeFileSync(join(profile,'user.js'),Object.entries(settings).map(([key,value])=>
  'user_pref('+JSON.stringify(key)+', '+JSON.stringify(value)+');').join('\n'));
const ip='127.0.0.1',report='/result-'+randomUUID();
let authority,address,weston,firefox,complete,reject;
const result=new Promise((ok,no)=>{complete=ok;reject=no});
result.catch(()=>{});
const probe=`
let done=false;
const send=data=>{
  if(done)return;
  done=true;
  fetch('${report}',{method:'POST',body:JSON.stringify(data)});
};
window.addEventListener('error',e=>send({error:String(e.message).slice(0,200)}));
const begin=performance.now();
let changed=false;
const check=setInterval(()=>{
  const state=window.inspectGame?.();
  if(!document.querySelector('#retry').hidden||state?.over){
    clearInterval(check);
    return send({error:document.querySelector('#stageText').textContent.slice(0,250)});
  }
  // The first draw can precede the worker's first one-second stats update.
  if(!state?.active||!Number.isInteger(state.frames)||state.frames<3||!document.querySelector('#loading').hidden)return;
  if(!changed){
    const q=document.querySelector('#quality');
    q.value='2';
    q.dispatchEvent(new Event('change'));
    changed=true;
    return;
  }
  if(state.lastDraw?.height!==1440)return;
  clearInterval(check);
  send({frames:state.frames,heap:state.heap,errors:state.errors,gl:state.gl,draws:state.lastDraw,
        packetsOut:state.packetsOut,ms:Math.round(performance.now()-begin)});
},200);`;
const server=http.createServer(async(req,res)=>{
  if(req.url==='/check'&&req.method==='GET'){
    try{
      const page=await fetch(address+'/wasm');
      assert.ok(page.ok);
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8',
        'Content-Security-Policy':page.headers.get('content-security-policy')});
      return res.end((await page.text()).replace('</body>','<script src="/check.js"></script></body>'));
    }catch(err){reject(err);res.writeHead(500);return res.end()}
  }
  if(req.url==='/check.js'&&req.method==='GET'){
    res.writeHead(200,{'Content-Type':'text/javascript'});
    return res.end(probe);
  }
  if(req.url===report&&req.method==='POST'&&req.headers.origin===address){
    let body='';
    req.on('data',chunk=>{if(body.length<4096)body+=chunk});
    req.on('end',()=>{res.end();try{complete(JSON.parse(body))}catch(err){reject(err)}});
    return;
  }
  return serveWasm(req,res,authority);
});
function start(name,args){
  const child=spawn(name,args,{cwd:temp,env,stdio:['ignore','ignore','pipe']});
  child.stderr.on('data',b=>{
    if(process.env.VERBOSE)process.stderr.write(b);
  });
  child.on('error',reject);
  return child;
}
async function stop(child){
  if(!child?.pid||child.exitCode!==null||child.signalCode)return;
  const exit=once(child,'exit');
  child.kill('SIGTERM');
  const timer=setTimeout(()=>child.kill('SIGKILL'),7000);
  await exit.finally(()=>clearTimeout(timer));
}
let timeout;
try{
  server.listen(0,ip);await once(server,'listening');
  authority=ip+':'+server.address().port;
  address='http://'+authority;
  server.on('upgrade',(req,socket)=>{if(req.url!=='/wasm/udp')socket.destroy()});
  attachWasm(server,authority,addr=>addr===ip);
  weston=start('weston',['--no-config','--backend=headless','--renderer=pixman','--shell=kiosk',
    '--socket='+name,'--idle-time=0','--width=1280','--height=720']);
  for(let i=0;!existsSync(join(temp,name));i++){
    if(i>=300||weston.exitCode!==null||!weston.pid)throw Error('Private Weston display is unavailable. Retry with VERBOSE=1.');
    await pause(50);
  }
  firefox=start(process.env.FIREFOX_PATH||'firefox',['--no-remote','--profile',profile,'--kiosk',address+'/check#debug']);
  firefox.once('exit',(code,signal)=>reject(Error('Firefox quit before the login screen '+(code??signal))));
  timeout=setTimeout(()=>reject(Error('Firefox login screen timed out')),140000);
  const info=await result;
  console.log('Firefox',info);
  assert.equal(info.error,undefined);
  assert.equal(info.gl,0);
  assert.deepEqual(info.errors,[]);
  assert.equal(info.packetsOut,0);
  assert.ok(info.frames>=3&&info.heap>=192*1024*1024);
  assert.ok(info.draws.draws>8&&info.draws.skipped===0);
  assert.deepEqual([info.draws.width,info.draws.height],[2560,1440]);
}finally{
  clearTimeout(timeout);
  await stop(firefox);
  await stop(weston);
  server.close();server.closeAllConnections();
  rmSync(temp,{recursive:true,force:true,maxRetries:3});
}
