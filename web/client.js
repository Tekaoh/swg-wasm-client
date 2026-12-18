import {Renderer} from './renderer.js';
import {inputs} from './keys.js';
import {BrowserSound} from './audio.js';
const get=id=>document.getElementById(id);
const canvas=get('screen'),loading=get('loading'),progress=document.querySelector('progress');
const stage=get('stage'),edge=get('edge'),menuKey=get('menuKey');
const captured=()=>document.pointerLockElement===canvas;
const fullscreen=()=>document.fullscreenElement===stage;
const debug=location.hash==='#debug',trace=location.hash==='#trace';
let worker,renderer,sound,active=false,over=false,pointer=1;
let drawn=0,since=performance.now(),edgeTimer,toastTimer,lastDraw,stats={};
const send=msg=>{if(!over)worker?.postMessage(msg)};
const read=(key,fallback)=>{try{return localStorage.getItem('swg.'+key)??fallback}catch{return fallback}};
const write=(key,v)=>{try{localStorage.setItem('swg.'+key,v)}catch{}};
let video,videoId,videoTimer;
function clearVideo(){
  clearTimeout(videoTimer);
  if(!video)return;
  video.onended=video.onerror=null;
  video.pause();video.removeAttribute('src');video.load();video.remove();
  video=null;videoId=0;
}
function movie({op,id,url,seconds,value}){
  if(op!=='play'){
    if(videoId!==id||!video)return;
    if(op==='stop')clearVideo();
    else if(op==='volume')video.volume=value;
    return;
  }
  clearVideo();
  const film=document.createElement('video');
  video=film;videoId=id;film.playsInline=true;
  film.muted=!sound.enabled;film.volume=0;
  const done=(failed=false)=>{
    if(video!==film)return;
    clearVideo();
    send({type:'movieDone',id});
    if(failed)note('This video could not play. Continuing the game.');
  };
  film.onended=()=>done();film.onerror=()=>done(true);
  videoTimer=setTimeout(()=>done(true),1000*(seconds+30));
  film.src=url;
  stage.append(film);
  film.play().catch(err=>{
    if(video!==film)return;
    if(err.name!=='NotAllowedError')return done(true);
    film.muted=true;
    film.play().catch(()=>done(true));
  });
}
function note(message,ms=3200){
  get('toast').textContent=message;get('toast').hidden=false;clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>get('toast').hidden=true,ms);
  return toastTimer;
}
function show(){
  if(over||captured())return;
  edge.classList.add('visible');clearTimeout(edgeTimer);
  edgeTimer=setTimeout(()=>edge.classList.remove('visible'),2400);
}
let cornerTimer,captureHint,escapeLock;
const escapeLocked=()=>fullscreen()&&escapeLock?.active;
function corner(inside){
  if(!inside){
    if(!cornerTimer)return;
    clearTimeout(cornerTimer);cornerTimer=null;get('corner').hidden=true;
  }else if(!cornerTimer&&!over&&captured()&&pointer&&!document.hidden){
    get('corner').hidden=false;
    cornerTimer=setTimeout(()=>{
      corner(false);
      if(captured()&&pointer&&!document.hidden)document.exitPointerLock();
    },900);
  }
}
const extraEscape=()=>menuKey.value==='F8'&&!escapeLocked()&&(captured()||fullscreen());
function hint(){
  if(escapeLocked())return 'Tap Esc for the game. Hold Esc to exit fullscreen.';
  if(extraEscape())return 'Press F8 for game Esc.';
  return 'Use Game Esc on the toolbar for menus.';
}
function keyboardAPI(){
  // Checking support at startup also makes Keyboard appear in Brave's
  // per-site Shields panel before the player enters fullscreen.
  const api=window.isSecureContext&&navigator.keyboard;
  return typeof api?.lock==='function'&&typeof api.unlock==='function'?api:null;
}
function showEscHelp(open){
  get('escDetails').hidden=!open;
  get('escHelp').setAttribute('aria-expanded',String(open));
}
function updateEscape(denied=false){
  const secure=window.isSecureContext,keyboard=keyboardAPI(),brave=!!navigator.brave,active=!!escapeLocked();
  const status=get('escMode');
  const setup=!keyboard||denied;
  status.classList.toggle('active',active);
  get('fallback').hidden=active;
  get('escHelp').hidden=!setup;
  get('useHttps').hidden=secure;
  get('braveHelp').hidden=!secure||!brave||!!keyboard;
  showEscHelp(false);
  if(active)status.textContent=hint();
  else if(escapeLock)status.textContent='Waiting for keyboard permission…';
  else if(denied)status.textContent='Keyboard access denied. The browser keeps Esc.';
  else if(!secure)status.textContent='On HTTP the browser controls Esc.';
  else if(!keyboard)status.textContent=(brave?'Brave':'The browser')+' reserves Esc in fullscreen.';
  else status.textContent='Click Fullscreen to use Esc in game menus.';
  const steps=get('escSteps');
  if(denied)steps.textContent='Allow keyboard access for this site, then leave and re-enter fullscreen using the player button.';
  else if(!secure&&brave)steps.textContent='If Brave still reserves Esc, open Esc setup on the HTTPS login screen for the Shields setting.';
  else if(secure&&!brave&&!keyboard)steps.textContent='This browser does not offer Keyboard Lock. Use Game Esc, select F8, or try the HTTPS player in Chrome.';
  else steps.textContent='Click Fullscreen and allow keyboard access if asked. Look for “Tap Esc for the game”.';
}
function captureChanged(){
  // Pointer lock freezes :hover over the capture button. Hide the entire
  // hit area until the browser actually reports that the mouse is free.
  corner(false);
  edge.hidden=over||captured();
  clearTimeout(edgeTimer);edge.classList.remove('visible');
  if(captureHint===toastTimer)get('toast').hidden=true;
  if(over){
    if(captured())document.exitPointerLock();
    return;
  }
  if(!captured())return show();
  canvas.focus({preventScroll:true});
  captureHint=note('Shift + F8 releases the mouse. '+hint()+
    '\nHold the cursor in the top-right corner for controls. Alt toggles the cursor.',3900);
}
async function toggleCapture(){
  if(over)return;
  canvas.focus({preventScroll:true});
  if(captured())return document.exitPointerLock();
  try{await canvas.requestPointerLock()}
  catch{captureError()}
}
function captureError(){
  if(!over&&!captured())note('Mouse capture was blocked. Click Capture mouse to try again.');
}
function releaseKeyboard(){
  escapeLock?.keyboard.unlock();
  escapeLock=null;
  updateEscape();
}
async function fullscreenChanged(){
  get('full').textContent=fullscreen()?'Windowed':'Fullscreen';
  if(over||!fullscreen())return releaseKeyboard();
  show();
  // Only in player fullscreen, and only Escape. Browsers without Keyboard
  // Lock (including plain LAN HTTP) reserve the physical exit gesture.
  const keyboard=keyboardAPI();
  if(!keyboard)return updateEscape();
  const request=escapeLock={keyboard,active:false};
  updateEscape();
  try{await keyboard.lock(['Escape'])}
  catch{
    if(request===escapeLock){escapeLock=null;updateEscape(true);show()}
    return;
  }
  // Permission can resolve after exit, shutdown or another fullscreen entry.
  if(escapeLock!==request||!fullscreen()||over){
    if(!escapeLock||escapeLock===request)keyboard.unlock();
    return;
  }
  request.active=true;
  updateEscape();
  show();
}
function releaseControls(){
  corner(false);releaseKeyboard();
  if(captured())document.exitPointerLock();
}
function finish(message){
  if(over)return;
  over=true;active=false;
  releaseControls();
  clearVideo();sound?.close();worker?.terminate();
  loading.hidden=false;edge.hidden=true;get('toast').hidden=true;
  get('stageText').textContent=message;
  get('percent').hidden=true;progress.hidden=true;get('retry').hidden=false;
}
get('retry').onclick=()=>location.reload();
function report(message){
  console.error(message);
  finish('The client stopped. '+message);
}
const quality=get('quality');
function resize(){
  corner(false);
  const scale=Number(quality.value);
  send({type:'display',width:1280*scale,height:720*scale});
}
function save(){
  canvas.toBlob(blob=>{
    if(!blob)return;
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);
    a.download='SWG-'+Date.now()+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  });
}
function receive({data:d}){
  if(over)return;
  try{
    switch(d.type){
      case 'progress':
        progress.value=d.percent;get('percent').textContent=d.percent+'%';
        get('stageText').textContent=d.text;break;
      case 'started':
        active=true;
        break;
      case 'draw':
        const previous=lastDraw;
        lastDraw=renderer.render(d.buffer);
        if(lastDraw.height!==previous?.height)
          quality.title='Rendering at '+lastDraw.width+' × '+lastDraw.height;
        if(d.ready){
          if(!loading.hidden){
            loading.hidden=true;canvas.focus({preventScroll:true});show();
            since=performance.now();
          }
          ++drawn;
          const now=performance.now();
          if(now-since>999){
            get('fps').textContent=Math.round(1000*drawn/(now-since))+' fps';since=now;drawn=0;
          }
        }
        send({type:'ack'});break;
      case 'sound':sound.handle(d);break;
      case 'movie':movie(d);break;
      case 'pointer':pointer=d.pointer;if(!pointer)corner(false);break;
      case 'stats':stats=d;break;
      case 'notice':note(d.text,12000);break;
      case 'trace':if(trace)window.captureReads=d.reads;break;
      case 'screenshot':save();break;
      case 'failed':report(d.reason);break;
      case 'quit':finish('You have exited the game.');break;
    }
  }catch(err){report(err.message)}
}
function updateSound(){
  get('audio').textContent=sound.enabled?'Sound on':'Sound off';
  if(video)video.muted=!sound.enabled;
}
function start(){
  renderer=new Renderer(canvas,false);
  const q=quality;
  for(const option of q.options)option.disabled=!renderer.supports(1280*option.value,720*option.value);
  const fallback=innerHeight*devicePixelRatio>=1300?'2':innerHeight*devicePixelRatio>=1000?'1.5':'1';
  q.value=read('resolution',fallback);
  if(!q.value||q.selectedOptions[0].disabled)q.value='1';
  canvas.addEventListener('webglcontextlost',()=>report('The WebGL context was lost.'));
  worker=new Worker('/wasm/worker.js',{name:'SWG client'});
  sound=new BrowserSound(send,read('sound','on')==='on');updateSound();
  worker.onmessage=receive;
  worker.onerror=e=>report(e.message||'The game worker could not start.');
  resize();
  get('audio').onclick=()=>{sound.mute(sound.enabled);updateSound();write('sound',sound.enabled?'on':'off');canvas.focus()};
  q.onchange=()=>{resize();write('resolution',q.value);canvas.focus()};
  const limit=get('limit');
  limit.value=read('fpsLimit','60');
  if(!limit.value)limit.value='60';
  const setRate=()=>send({type:'rate',rate:Number(limit.value)});
  limit.onchange=()=>{setRate();write('fpsLimit',limit.value);canvas.focus()};
  setRate();
  const tap=(scan,vk)=>{
    send({type:'key',scan,vk,down:true});send({type:'key',scan,vk,down:false});
  };
  for(const [id,scan,vk] of [['alt',56,164],['escape',1,27]])
    get(id).onclick=()=>{canvas.focus();sound.unlock();tap(scan,vk)};
  get('full').onclick=async()=>{
    try{if(fullscreen())await document.exitFullscreen();else await stage.requestFullscreen()}
    catch{note('Use F11 to toggle fullscreen in this browser.')}
    canvas.focus();
  };
  // Only an explicit F8 choice survives. Retire saved Backtick overrides.
  const saved=read('menuKey','off');
  menuKey.value=saved==='F8'?'F8':'off';
  if(saved!==menuKey.value)write('menuKey',menuKey.value);
  menuKey.onchange=()=>{write('menuKey',menuKey.value);canvas.focus()};
  get('securePlayer').href='https://'+location.host+'/wasm';
  get('escHelp').onclick=()=>{
    showEscHelp(get('escDetails').hidden);
    if(get('escDetails').hidden)canvas.focus();
    show();
  };
  canvas.addEventListener('focus',()=>showEscHelp(false));
  updateEscape();
  get('capture').onclick=toggleCapture;
  document.addEventListener('fullscreenchange',fullscreenChanged);
  document.addEventListener('pointerlockchange',captureChanged);
  document.addEventListener('pointerlockerror',captureError);
  inputs(canvas,send,{unlock:()=>sound.unlock(),show,pointer:()=>pointer,toggleCapture,
    extraEscape,escapeLocked,gameEscape:()=>tap(1,27),corner});
  window.addEventListener('pagehide',()=>{releaseControls();send({type:'close'});sound.close()},{once:true});
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
  let guid=read('guid','');
  if(!/^[0-9a-f-]{36}$/.test(guid)){
    const b=crypto.getRandomValues(new Uint8Array(16));b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;
    guid=[...b].map((v,i)=>([4,6,8,10].includes(i)?'-':'')+v.toString(16).padStart(2,'0')).join('');
    write('guid',guid);
  }
  if(trace||debug)window.inspectGame=()=>({...stats,active,over,lastDraw,pointer,resources:renderer.resources.size,
    programs:renderer.programs.size,errors:[...renderer.errors].slice(0,8),gl:renderer.gl.getError(),voices:sound.live.size});
  if(trace)window.exportReads=()=>{window.captureReads=null;send({type:'trace'})};
  send({type:'boot',guid,verbose:debug||trace,trace});
}
try{start()}catch(error){report(error.message)}
