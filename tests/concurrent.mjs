// Independent private browser contexts. No game sign-in or character changes.
import assert from 'node:assert/strict';
import {makeBrowser} from './browser.mjs';

const base=(process.env.SITE||'http://127.0.0.1:8910/wasm').split('#')[0].replace(/\/$/,'');
const {browser,page}=await makeBrowser();
const failures=[];
const status=async()=>{
  const response=await fetch(base+'/status');
  assert.equal(response.status,200);
  return response.json();
};
const stats=p=>p.evaluate(()=>window.inspectGame());
async function boot(p){
  p.removeAllListeners('console');
  p.on('pageerror',e=>failures.push(e.message));
  p.on('console',m=>{if(m.type()==='error')failures.push(m.text().slice(0,200))});
  const sockets=[];
  p.on('websocket',ws=>sockets.push(new URL(ws.url()).pathname));
  await p.setViewportSize({width:1280,height:720});
  await p.goto(base+'#debug',{timeout:45000});
  await p.waitForFunction(()=>window.inspectGame?.().over||(
    document.querySelector('#loading').hidden&&window.inspectGame?.().frames>1
  ),null,{timeout:120000});
  const snapshot=await stats(p);
  assert.equal(snapshot.over,false);
  assert.equal(snapshot.active,true);
  assert.equal(snapshot.packetsOut,0);
  assert.equal(snapshot.gl,0);
  assert.deepEqual(snapshot.errors,[]);
  assert.ok(snapshot.lastDraw.draws>8);
  assert.equal(snapshot.lastDraw.skipped,0);
  assert.equal(p.workers().length,1);
  assert.deepEqual(sockets,['/wasm/udp']);
  return snapshot.frames;
}
try{
  const before=await status();
  const second=await browser.newPage();
  assert.notEqual(page.context(),second.context());
  const frames=await Promise.all([boot(page),boot(second)]);
  const both=await status();
  assert.ok(both.players>=2);
  console.log('Two WebAssembly clients at login',frames,'frames, relay count',both.players);
  await page.selectOption('#limit','30');
  await second.selectOption('#limit','60');
  await page.selectOption('#quality','1.5');
  await page.waitForFunction(()=>window.inspectGame().lastDraw.height===1080,null,{timeout:30000});
  const wide=await stats(page);
  assert.equal(wide.lastDraw.width,1920);
  assert.equal(wide.gl,0);
  assert.deepEqual(wide.errors,[]);
  assert.equal((await stats(second)).lastDraw.height,720);
  assert.equal(await page.workers()[0].evaluate(()=>rate),30);
  assert.equal(await second.workers()[0].evaluate(()=>rate),60);
  await page.context().close();
  const previous=(await stats(second)).frames;
  await second.waitForFunction(n=>window.inspectGame().frames>n+4,previous,{timeout:30000});
  const next=await stats(second);
  assert.deepEqual([next.lastDraw.width,next.lastDraw.height],[1280,720]);
  assert.equal(next.over,false);
  assert.equal(next.gl,0);
  assert.deepEqual(next.errors,[]);
  assert.equal(next.packetsOut,0);
  assert.deepEqual(failures,[]);
  const remaining=await status();
  assert.ok(remaining.players>=1);
  console.log('Other client advanced',next.frames-previous,'frames after close');
  await second.context().close();
  // An unrelated player can join or leave during a LAN test. Only assert the
  // exact final count when running against a private, initially empty server.
  if(new URL(base).hostname==='127.0.0.1'&&before.players===0){
    const deadline=Date.now()+5000;
    while((await status()).players>0&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,100));
    assert.equal((await status()).players,0);
  }
  console.log('Independent browser sessions passed');
}finally{
  await browser.close();
}
