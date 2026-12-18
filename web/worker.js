'use strict';
importScripts('shelf.js','udp.js','profiles.js');
const profiles=new BrowserProfiles();
let lastProfile=0;
Error.stackTraceLimit=45;
let game,shelf,udp,ready=false,stopped=false,active=false,verbose=false;
let inFlight=0,frames=0,rate=60,slow=false,lastStats=0,lastUI=-1,timer;
let prefetched=0;
let display={width:1280,height:720},pendingDisplay;
function applyDisplay(){
  if(!pendingDisplay)return;
  const {width,height}=pendingDisplay;
  if(!game._webResize(width,height))throw Error('Invalid display resolution');
  display={width,height};
  pendingDisplay=null;
}
const say=(type,details={})=>postMessage({type,...details});
const progress=(text,percent)=>say('progress',{text,percent});
let nameTimer;
function waitingName(started){
  clearTimeout(nameTimer);
  if(started)nameTimer=setTimeout(()=>say('notice',{
    text:'Still waiting for the server. If it stalls, close the name window, go Back and reopen character creation.'
  }),20000);
}
function halt(error){
  if(stopped)return;
  stopped=true;clearTimeout(timer);udp?.stop();
  if(shelf?.trace)say("trace",{reads:shelf.trace});
  console.error(error?.stack||error);
  say('failed',{reason:error?.message||String(error)});
}
addEventListener('unhandledrejection',e=>halt(e.reason));
function drawFrame(buffer){
  if(stopped)return;
  ++frames;++inFlight;
  postMessage({type:'draw',buffer,ready},[buffer]);
}
const audio={
  begin(id,start,n,offset,a,b,loop,l,r,rate,heap){
    if(stopped)return;
    const bytes=heap.buffer.slice(start,start+n);
    postMessage({type:'sound',op:'begin',id,offset,a,b,loop,l,r,rate,bytes},[bytes]);
  },
  params(id,l,r,rate){say('sound',{op:'params',id,l,r,rate})},
  stop(id){say('sound',{op:'stop',id})}
};
const stages={SharedThread:56,SharedFile:58,SharedGame:61,SharedTerrain:67,ClientAudio:69,ClientObject:70,
  ClientAnimation:71,ClientGame:74,SharedIoWin:84,SwgClientUserInterface:86};
function diagnostic(line){
  const stage=/^Starting Setup(\w+)::/.exec(line)?.[1];
  if(stage&&stages[stage])progress(stage==='ClientGame'?'Loading game data':stage==='SwgClientUserInterface'?'Building the interface':'Starting the client',stages[stage]);
  if(/FATAL|Aborted\(|Assertion failed|Unmapped render|No vertex program/.test(line))console.error(line);
  else if(verbose&&(!ready||line.includes('WARNING')))console.debug(line);
}
const urlOf=entry=>'/wasm/data/'+entry.key+'/'+entry.path;
function enterTerrain(file){
  // The engine creates the scene synchronously. Fetch a few common ranges
  // per planet in the game worker before it starts thousands of small reads.
  const download=entry=>{
    const xhr=new XMLHttpRequest();
    xhr.open('GET',urlOf(entry),false);
    xhr.responseType='arraybuffer';
    xhr.send();
    return xhr.status===200?xhr.response:null;
  };
  shelf.enterTerrain(file,navigator.connection?.saveData?null:download);
}
// Only CutScene can start a clip. Keep its ID until ended, skipped or failed.
const movies={
  files:[],serial:0,current:0,clip:null,
  play(name){
    const path=name.toLowerCase().replaceAll('\\','/');
    const clip=this.files.find(c=>c.source===path);
    if(!clip)return 0;
    if(this.current)this.stop(this.current);
    this.current=++this.serial;
    this.clip=clip;
    say('movie',{op:'play',id:this.current,url:urlOf(clip),seconds:clip.seconds});
    return this.current;
  },
  volume(id,value){if(this.current===id)say('movie',{op:'volume',id,value})},
  stop(id){
    if(this.current!==id)return;
    this.current=0;this.clip=null;
    say('movie',{op:'stop',id});
  }
};
async function get(entry,received){
  const r=await fetch(urlOf(entry));
  if(!r.ok)throw Error('Download failed for '+entry.path+' ('+r.status+')');
  let bytes;
  if(received&&r.body){
    const body=new Uint8Array(entry.bytes);
    const reader=r.body.getReader();
    let pos=0;
    for(;;){
      const {value,done}=await reader.read();
      if(done)break;
      if(pos+value.length>body.length)throw Error('Unexpected size for '+entry.path);
      body.set(value,pos);pos+=value.length;received(value.length);
    }
    if(pos!==body.length)throw Error('Incomplete '+entry.path);
    bytes=body.buffer;
  }else{
    bytes=await r.arrayBuffer();
    received?.(bytes.byteLength);
  }
  if(bytes.byteLength!==entry.bytes)throw Error('Incomplete '+entry.path);
  return bytes;
}
function tick(){
  timer=undefined;
  if(!ready||stopped||inFlight>=2)return;
  const t=performance.now();
  try{
    applyDisplay();
    if(!game._webFrame()){
      stopped=true;udp.stop();profiles.flush().finally(()=>say('quit'));return;
    }
    const pointer=game._webPointer();
    if(pointer!==lastUI){lastUI=pointer;say('pointer',{pointer})}
    if(t-lastProfile>2500){lastProfile=t;profiles.flush()}
    if(t-lastStats>1000){
      lastStats=t;
      const pos=verbose?game._webPosition()>>>2:0;
      say('stats',{heap:game.HEAPU8.byteLength,packetsIn:udp.packetsIn,packetsOut:udp.packetsOut,
        scene:verbose?game.UTF8ToString(game._webScene()):undefined,
        serverTime:verbose?game._webServerTime()>>>0:undefined,
        loading:verbose&&game._webLoading?!!game._webLoading():undefined,
        position:pos?[...game.HEAPF32.subarray(pos,pos+3)]:undefined,
        restored:profiles.count,saved:profiles.saved,storage:!!profiles.db,
        reads:shelf.reads,misses:shelf.misses,bytes:shelf.bytes,prefetched,frames,
        terrain:verbose?shelf.terrain:undefined,zoneBytes:shelf.zoneBytes});
    }
  }catch(e){halt(e);return}
  const period=1000/(slow?10:rate);
  timer=setTimeout(tick,Math.max(0,period-(performance.now()-t)));
}
async function warm(queue){
  while(queue.length&&!stopped){
    const entry=queue.shift();
    try{
      const bytes=await get(entry);
      if(!stopped){shelf.add(bytes);prefetched+=bytes.byteLength}
    }catch{
      // A partial download is harmless. The normal file reader fetches
      // anything missing from this optional cache.
      if(verbose)console.debug('Skipped background pack',entry.path);
    }
  }
}
async function boot(options){
  if(active)return;
  active=true;verbose=options.verbose;
  progress('Reading the game index',4);
  const response=await fetch('/wasm/manifest.json',{cache:'no-store'});
  if(!response.ok)throw Error('Server does not have a matching asset pack');
  const meta=await response.json();
  movies.files=meta.movies||[];
  importScripts(urlOf(meta.loader));
  const size=meta.wasm.bytes+meta.core.bytes+meta.startup.bytes;
  let current=0,percent=11;
  const received=n=>{
    current+=n;
    const next=12+Math.floor(30*current/size);
    if(next!==percent){
      percent=next;progress('Loading the client and game files',percent);
    }
  };
  received(0);
  const [wasmBinary,core,startup,locals]=await Promise.all([
    get(meta.wasm,received),get(meta.core,received),get(meta.startup,received),profiles.open()
  ]);
  progress('Preparing the game files',43);
  shelf=new ArchiveShelf(meta,startup,()=>{});
  if(meta.additional?.length&&!navigator.connection?.saveData){
    const queue=meta.additional.slice();
    warm(queue);warm(queue);
  }
  if(options.trace)shelf.trace=[];
  udp=new GameRelay((self.location.protocol==='https:'?'wss://':'ws://')+self.location.host+'/wasm/udp');
  game=await buildSwg({
    wasmBinary,packages:shelf.packages,readPackage:shelf.read.bind(shelf),drawFrame,audio,udp,waitingName,movies,enterTerrain,
    print:diagnostic,printErr:diagnostic,screenShot:()=>say('screenshot')
  });
  mountFiles(game.FS,core);
  profiles.restore(game.FS,locals);
  if(game.ENV)game.ENV.SWG_CLIENT_GUID=options.guid;
  progress('Connecting to the LAN server',53);
  await udp.connect(()=>halt(Error('Disconnected from the LAN server')));
  applyDisplay();
  if(!game._webInit())throw Error('The game stopped during startup');
  progress('Opening the login screen',98);
  ready=true;
  say('started');
  tick();
}
onmessage=({data:d})=>{
  if(stopped)return;
  try{
    switch(d.type){
      case 'boot':boot(d).catch(halt);return;
      case 'display':pendingDisplay=d;return;
      case 'ack':inFlight=Math.max(0,inFlight-1);if(ready&&timer===undefined)timer=setTimeout(tick,0);return;
      case 'rate':rate=[30,60,90,120].includes(d.rate)?d.rate:60;return;
      case 'audioLength':game?._webAudioLength(d.id,d.ms);return;
      case 'audioDone':game?._webAudioDone(d.id);return;
      case 'movieDone':movies.stop(d.id);return;
      case 'trace':if(shelf?.trace)say('trace',{reads:shelf.trace});return;
      case 'close':if(ready)game._webDisconnect();stopped=true;udp?.stop();profiles.flush();return;
    }
    if(!ready)return;
    switch(d.type){
      case 'key':game._webKey(d.scan,d.vk,+d.down);break;
      case 'char':for(let i=0;i<d.value.length;i++)game._webChar(d.value.charCodeAt(i));break;
      case 'mouse':
        // A pointer event can arrive between a native resize and the
        // browser presenting the new frame. Its coordinates use the
        // displayed frame's pixel grid.
        game._webMouse(Math.floor(d.x*display.width/d.width),Math.floor(d.y*display.height/d.height),d.dx,d.dy,d.wheel);
        break;
      case 'button':game._webButton(d.button,+d.down);break;
      case 'reset':game._webReset();break;
      case 'hidden':slow=d.value;if(slow){game._webReset();profiles.flush()}break;
      case 'quit':game._webQuit();break;
    }
  }catch(e){halt(e)}
}
