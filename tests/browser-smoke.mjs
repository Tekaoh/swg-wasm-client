// Real browser smoke test. No account sign-in and no character changes.
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {makeBrowser} from './browser.mjs';

const origin=process.env.SITE||'http://127.0.0.1:8910/wasm';
const {browser,page}=await makeBrowser();
const failures=[],requests=[],sockets=[];
page.removeAllListeners('console');
page.on('pageerror',e=>failures.push(e.message));
page.on('console',msg=>{
  if(msg.type()==='error')failures.push(msg.text().slice(0,180));
});
page.on('request',r=>requests.push(new URL(r.url()).pathname));
page.on('response',r=>{if(r.status()>=400)failures.push([r.url(),r.status()])});
page.on('websocket',s=>sockets.push(new URL(s.url()).pathname));
const stats=()=>page.evaluate(()=>window.inspectGame());
const wait=async predicate=>page.waitForFunction(predicate,null,{timeout:90000});
try{
  await page.setViewportSize({width:1280,height:720});
  const start=performance.now();
  await page.goto(origin.split('#')[0]+'#debug');
  await wait(()=>window.inspectGame?.().over||(document.querySelector('#loading').hidden&&window.inspectGame?.().frames>0));
  const login=await stats();
  console.log('Login screen',Math.round(performance.now()-start),'ms',login.lastDraw,'heap',login.heap,'bytes');
  assert.equal(login.over,false);
  assert.equal(login.active,true);
  assert.deepEqual(login.errors,[]);
  assert.equal(login.gl,0);
  assert.ok(login.lastDraw.draws>8);
  assert.equal(login.lastDraw.skipped,0);
  assert.equal(login.packetsOut,0);
  assert.equal(page.workers().length,1);
  assert.deepEqual(sockets,['/wasm/udp']);
  assert.ok(requests.some(p=>p.endsWith('/swg.wasm')));
  assert.equal(requests.some(p=>p.endsWith('.webm')),false);
  assert.equal(requests.some(p=>/^\/(player|hybrid)\//.test(p)),false);
  // Browser UI and native input are operational without signing in.
  await page.keyboard.type('test',{delay:32});
  for(let i=0;i<4;i++)await page.keyboard.press('Backspace');
  await page.selectOption('#limit','30');
  const worker=page.workers()[0];
  assert.equal(await worker.evaluate(()=>rate),30);
  await page.selectOption('#limit','60');
  await worker.evaluate(()=>{
    // Resolve Emscripten's lazy export before wrapping the native function.
    game._webMouse(-1,-1,0,0,0);
    const nativeMouse=game._webMouse;
    game._webMouse=(...args)=>{
      self.mouseSamples?.push(args.slice(0,2));
      return nativeMouse(...args);
    };
  });
  for(const [scale,w,h] of [['1.5',1920,1080],['2',2560,1440],['0.75',960,540],['1',1280,720]]){
    await page.selectOption('#quality',scale);
    await page.waitForFunction(h=>{
      const s=window.inspectGame();
      return s.over||s.lastDraw?.height===h;
    },h,{timeout:15000});
    const s=await stats();
    assert.equal(s.over,false);
    assert.deepEqual([s.lastDraw.width,s.lastDraw.height],[w,h]);
    assert.equal(s.lastDraw.skipped,0);
    assert.ok(s.lastDraw.draws>8);
    assert.deepEqual(s.errors,[]);
    assert.equal(s.gl,0);
    const dims=await page.evaluate(()=>{
      const c=document.querySelector('canvas'),gl=c.getContext('webgl2');
      return [c.width,c.height,gl.drawingBufferWidth,gl.drawingBufferHeight];
    });
    assert.deepEqual(dims,[w,h,w,h]);
    // Keep the CSS viewport at 1280x720 to exercise scaling in both
    // directions. Check what reaches the native DirectInput adapter.
    await worker.evaluate(()=>{self.mouseSamples=[]});
    await page.mouse.move(640,360);
    await page.mouse.move(1200,640);
    const samples=await worker.evaluate(async()=>{
      // Playwright can inspect the worker before its message queue drains.
      const until=performance.now()+2500;
      while(self.mouseSamples.length<2&&performance.now()<until)
        await new Promise(resolve=>setTimeout(resolve,16));
      return self.mouseSamples;
    });
    assert.deepEqual(samples.slice(-2),[[640*scale,360*scale],[1200*scale,640*scale]]);
    console.log('Native display',s.lastDraw,'mouse',samples);
  }
  // Exercise the same movie player and decoder used by the game without
  // signing in or sending a game command.
  const clips=await worker.evaluate(()=>movies.files.length);
  if(clips){
    const id=await worker.evaluate(()=>movies.play('video/profession_medic.bik'));
    assert.ok(id>0);
    await wait(()=>document.querySelector('video')?.currentTime>0.35);
    const frame=await page.evaluate(()=>{
      const m=document.querySelector('video');
      return [m.videoWidth,m.videoHeight,m.readyState,m.getVideoPlaybackQuality().totalVideoFrames];
    });
    assert.ok(frame[0]>0&&frame[1]>0&&frame[2]>=2&&frame[3]>0);
    console.log('Movie playback',clips,'clips',frame);
    await page.evaluate(()=>{const v=document.querySelector('video');v.currentTime=v.duration-0.3});
    await wait(()=>!document.querySelector('video'));
    assert.equal(await worker.evaluate(()=>movies.current),0);
    await worker.evaluate(()=>movies.play('video/profession_medic.bik'));
    await wait(()=>!!document.querySelector('video'));
    await worker.evaluate(()=>movies.stop(movies.current));
    await wait(()=>!document.querySelector('video'));
  }
  const end=await stats();
  assert.equal(end.over,false);
  assert.deepEqual(end.errors,[]);
  assert.equal(end.gl,0);
  assert.deepEqual(failures,[]);
  console.log('WebAssembly, WebGL2, relay and UI passed');
  await page.goto('about:blank');
}finally{
  await browser.close();
}
