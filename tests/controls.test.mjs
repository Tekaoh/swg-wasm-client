// Exercise the actual player page and DOM listeners without opening a relay.
// Stub the native worker and the browser permission decisions independently.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {makeBrowser} from './browser.mjs';

const escape=[{type:'key',scan:1,vk:27,down:true},{type:'key',scan:1,vk:27,down:false}];
const tick=String.fromCharCode(96);
const backtick=[{type:'key',scan:41,vk:192,down:true},{type:'char',value:tick},{type:'key',scan:41,vk:192,down:false}];
async function fixture(t){
  const {browser,page}=await makeBrowser();
  t.after(()=>browser.close());
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  t.after(()=>assert.deepEqual(errors,[]));
  await page.route('**/*',async route=>{
    const file=new URL(route.request().url()).pathname.slice(6)||'index.html';
    const contentType=file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html';
    if(file==='renderer.js')return route.fulfill({contentType,body:
      'export class Renderer {supports(){return true} render(){return {width:1280,height:720}}}'});
    if(file==='audio.js')return route.fulfill({contentType,body:
      'export class BrowserSound {unlock(){} close(){}}'});
    if(!['index.html','style.css','keys.js','client.js'].includes(file))return route.abort();
    return route.fulfill({contentType,body:await readFile(new URL('../web/'+file,import.meta.url))});
  });
  await page.clock.install({time:new Date('2026-01-01T00:00:00Z')});
  await page.clock.pauseAt(new Date('2026-01-01T00:00:02Z'));
  await page.addInitScript(()=>{
    const output=window.output=[],requests=window.requests=[];
    window.Worker=class {
      constructor(){window.receive=data=>this.onmessage({data})}
      postMessage(data){
        if(data.type==='boot')window.receive({type:'draw',ready:true});
        if(['key','char','button'].includes(data.type))output.push(data);
      }
      terminate(){}
    };
    const event=name=>document.dispatchEvent(new Event(name));
    const set=(target,name,value)=>Object.defineProperty(target,name,{configurable:true,value});
    window.setMouse=target=>{set(document,'pointerLockElement',target);event('pointerlockchange')};
    HTMLCanvasElement.prototype.requestPointerLock=async function(){
      if(window.denyMouse)throw Error('capture denied');
      window.setMouse(this);
    };
    document.exitPointerLock=()=>window.setMouse(null);
    window.setFull=target=>{set(document,'fullscreenElement',target);event('fullscreenchange')};
    HTMLElement.prototype.requestFullscreen=async function(){window.setFull(this)};
    document.exitFullscreen=async()=>window.setFull(null);
    window.keyboardMode=mode=>set(navigator,'keyboard',mode==='missing'?null:{
      lock:async codes=>{
        requests.push(codes);
        if(mode==='refuse')throw Error('denied');
        if(mode==='wait')await new Promise(done=>{window.accept=done});
      },
      unlock:()=>requests.push('unlock')
    });
    window.keyboardMode('missing');
    window.move=(movementX,movementY)=>document.querySelector('canvas')
      .dispatchEvent(new MouseEvent('mousemove',{movementX,movementY,bubbles:true}));
    // Linux Chrome can keep sending unflagged keydowns for a held key
    // after it has released pointer lock or keyboard lock.
    window.repeatDown=(code,shiftKey=false)=>document.querySelector('canvas').dispatchEvent(
      new KeyboardEvent('keydown',{code,shiftKey,bubbles:true,cancelable:true,repeat:false}));
  });
  await page.goto('http://127.0.0.1/wasm/');
  assert.equal(await page.locator('#loading').isHidden(),true);
  return {
    page,click:id=>page.evaluate(id=>document.getElementById(id).click(),id),
    press:key=>page.keyboard.press(key),el:id=>page.locator('#'+id),
    events:()=>page.evaluate(()=>output.splice(0)),
    move:(x,y)=>page.evaluate(([x,y])=>move(x,y),[x,y]),
    state:()=>page.evaluate(()=>({
      mouse:!!document.pointerLockElement,fullscreen:!!document.fullscreenElement,
      locked:document.getElementById('fallback').hidden,corner:!document.getElementById('corner').hidden
    }))
  };
}

test('capture hides the toolbar, with a cancellable escape in game cursor mode',async t=>{
  const {page,el,click,press,move,state}=await fixture(t);
  const b=await el('capture').boundingBox();
  await page.mouse.move(b.x+b.width/2,b.y+b.height/2);
  await click('capture');
  assert.equal(await el('controls').isVisible(),false);
  assert.match(await el('toast').innerText(),/Shift \+ F8/);
  await page.clock.fastForward(5000);
  assert.equal(await el('toast').isVisible(),false);
  assert.equal(await el('controls').isVisible(),false);
  await move(800,-600);
  assert.ok((await state()).corner);
  await page.clock.fastForward(600);
  await move(-200,200);
  await page.clock.fastForward(1200);
  assert.ok((await state()).mouse);
  assert.ok(!(await state()).corner);
  await move(600,-700);
  await page.evaluate(()=>receive({type:'pointer',pointer:0}));
  await move(600,-700);
  await page.clock.fastForward(1500);
  assert.ok((await state()).mouse);
  assert.ok(!(await state()).corner);
  await page.evaluate(()=>receive({type:'pointer',pointer:1}));
  await el('screen').dispatchEvent('mousedown',{button:0});
  await move(900,-700);
  await page.clock.fastForward(1300);
  await el('screen').dispatchEvent('mouseup',{button:0});
  assert.ok((await state()).mouse);
  assert.ok(!(await state()).corner);
  await move(900,-700);
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await page.clock.fastForward(1200);
  assert.ok((await state()).mouse);
  assert.ok(!(await state()).corner);
  await move(990,-750);
  await page.clock.fastForward(750);
  await move(5,-5);
  await page.clock.fastForward(200);
  assert.ok(!(await state()).mouse);
  assert.ok(!(await state()).corner);
  assert.equal(await el('controls').isVisible(),true);
  assert.match(await el('edge').getAttribute('class'),/visible/);
  await page.keyboard.down('Shift');
  await page.keyboard.down('F8');
  await page.evaluate(()=>repeatDown('F8',true));
  await page.keyboard.up('F8');
  await page.keyboard.up('Shift');
  assert.ok((await state()).mouse);
  await press('Shift+F8');
  assert.ok(!(await state()).mouse);
  assert.equal(await el('toast').isVisible(),false);
  await page.evaluate(()=>{window.denyMouse=true});
  await click('capture');
  assert.ok(!(await state()).mouse);
  assert.match(await el('toast').innerText(),/blocked/);
});

test('Backtick always reaches the game, including from an old profile',async t=>{
  const {page,el,press,click,events,state}=await fixture(t);
  assert.equal(await el('menuKey').inputValue(),'off');
  assert.equal(await el('menuKey').locator('option[value="Backquote"]').count(),0);
  await page.evaluate(()=>localStorage.setItem('swg.menuKey','Backquote'));
  await page.reload();
  assert.equal(await el('menuKey').inputValue(),'off');
  assert.equal(await page.evaluate(()=>localStorage.getItem('swg.menuKey')),'off');
  await press('Backquote');
  assert.deepEqual(await events(),backtick);
  await click('escape');
  assert.deepEqual(await events(),escape);
  await click('capture');
  await press('Backquote');
  assert.deepEqual(await events(),backtick);
  await press('F8');
  assert.deepEqual((await events()).map(e=>e.scan),[66,66]);
  assert.ok((await state()).mouse);
  await press('Shift+Backquote');
  const tilde=await events();
  assert.ok(tilde.some(e=>e.type==='char'&&e.value==='~'));
  assert.ok(!tilde.some(e=>e.scan===1));
  // A browser-initiated escape must not attempt to reacquire the pointer.
  await page.evaluate(()=>setMouse(null));
  await page.clock.fastForward(4000);
  assert.ok(!(await state()).mouse);
  await click('full');
  await press('Backquote');
  assert.deepEqual(await events(),backtick);
  await click('capture');
  await press('Backquote');
  assert.deepEqual(await events(),backtick);
  assert.ok((await state()).mouse&&(await state()).fullscreen);
});

test('only an explicit F8 choice sends extra Esc and never changes Backtick',async t=>{
  const {page,el,press,click,events,state}=await fixture(t);
  await el('menuKey').selectOption('F8');
  await press('F8');
  assert.deepEqual((await events()).map(e=>e.scan),[66,66]);
  await click('full');
  await page.keyboard.down('F8');
  await page.keyboard.down('F8');
  await page.evaluate(()=>repeatDown('F8'));
  await page.keyboard.up('F8');
  assert.deepEqual(await events(),escape);
  await press('Shift+F8');
  assert.ok((await state()).mouse);
  assert.ok((await events()).every(e=>e.scan===42));
  await press('Shift+F8');
  await events();
  await press('Backquote');
  assert.deepEqual(await events(),backtick);
  await page.reload();
  assert.equal(await el('menuKey').inputValue(),'F8');
  await click('full');
  await press('F8');
  assert.deepEqual(await events(),escape);
  await el('menuKey').selectOption('off');
  await press('F8');
  assert.deepEqual((await events()).map(e=>e.scan),[66,66]);
  await press('Backquote');
  assert.deepEqual(await events(),backtick);
});

test('Esc setup distinguishes LAN HTTP, Brave Shields and unsupported browsers',async t=>{
  const {page,el,click,state}=await fixture(t);
  await page.addInitScript(()=>Object.defineProperty(navigator,'brave',{configurable:true,value:{}}));
  await page.goto('http://lan.test:8443/wasm/');
  assert.equal(await page.evaluate(()=>window.isSecureContext),false);
  await page.evaluate(()=>keyboardMode('allow'));
  await click('full');
  assert.deepEqual(await page.evaluate(()=>requests),[]);
  assert.match(await el('escMode').innerText(),/HTTP/);
  assert.equal(await el('escHelp').getAttribute('aria-expanded'),'false');
  await click('escHelp');
  assert.equal(await el('escHelp').getAttribute('aria-expanded'),'true');
  assert.ok(await el('securePlayer').isVisible());
  assert.ok(await el('braveHelp').isHidden());
  assert.match(await el('escDetails').innerText(),/Log out first.*switch this tab/);
  assert.equal(await el('securePlayer').getAttribute('href'),'https://lan.test:8443/wasm');
  await click('escHelp');
  assert.ok(await el('escDetails').isHidden());
  await click('escHelp');
  await Promise.all([page.waitForURL('https://lan.test:8443/wasm',{timeout:5000}),click('securePlayer')]);
  assert.equal(page.context().pages().length,1);
  assert.match(await el('escMode').innerText(),/Brave reserves Esc/);
  await el('escHelp').focus();
  await click('escHelp');
  assert.ok(await el('securePlayer').isHidden());
  assert.match(await el('escDetails').innerText(),/Block fingerprinting.*only Keyboard/);
  await el('screen').focus();
  assert.ok(await el('escDetails').isHidden());
  assert.equal(await el('escHelp').getAttribute('aria-expanded'),'false');
  await click('full');
  assert.equal((await state()).locked,false);
  await click('full');
  await page.evaluate(()=>Object.defineProperty(navigator,'brave',{value:undefined}));
  await click('full');
  await click('escHelp');
  assert.ok(await el('braveHelp').isHidden());
  assert.match(await el('escDetails').innerText(),/does not offer Keyboard Lock/);
  await click('full');
  await page.evaluate(()=>keyboardMode('allow'));
  await click('full');
  assert.equal((await state()).locked,true);
  assert.ok(await el('escHelp').isHidden());
  assert.ok(await el('escDetails').isHidden());
  assert.match(await el('escMode').innerText(),/Tap Esc for the game/);
});

test('fullscreen locks only Escape, recovers from denial and ignores stale permission grants',async t=>{
  const {page,el,press,click,events,state}=await fixture(t);
  await page.evaluate(()=>keyboardMode('refuse'));
  await click('full');
  await press('Backquote');
  assert.deepEqual(await events(),backtick);
  assert.equal((await state()).locked,false);
  assert.match(await el('escMode').innerText(),/denied/);
  await click('escHelp');
  assert.match(await el('escDetails').innerText(),/Allow keyboard access/);
  await click('full');
  await page.evaluate(()=>keyboardMode('wait'));
  await click('full');
  assert.match(await el('escMode').innerText(),/Waiting/);
  await click('full');
  await page.evaluate(()=>accept());
  assert.equal((await state()).locked,false);
  assert.equal(await page.evaluate(()=>requests.at(-1)),'unlock');
  await page.evaluate(()=>keyboardMode('allow'));
  await el('menuKey').selectOption('F8');
  await click('full');
  assert.ok((await state()).locked);
  assert.match(await el('escMode').innerText(),/Hold Esc/);
  assert.deepEqual(await page.evaluate(()=>requests.filter(Array.isArray)),[['Escape'],['Escape'],['Escape']]);
  await click('capture');
  await press('Escape');
  assert.deepEqual(await events(),escape);
  assert.deepEqual(await state(),{mouse:true,fullscreen:true,locked:true,corner:false});
  await press('Backquote');
  assert.deepEqual(await events(),backtick);
  await press('F8');
  assert.deepEqual((await events()).map(e=>e.scan),[66,66]);
  // On a long hold the browser removes both locks while Esc is still
  // physically down. Neither the hold nor late repeats should open menus.
  await page.keyboard.down('Escape');
  await page.keyboard.down('Escape');
  assert.deepEqual(await events(),[]);
  await page.evaluate(()=>{setMouse(null);setFull(null)});
  await page.keyboard.down('Escape');
  await page.evaluate(()=>{repeatDown('Escape');repeatDown('Escape')});
  await page.keyboard.up('Escape');
  assert.deepEqual(await events(),[]);
  await press('Escape');
  assert.deepEqual(await events(),escape);
  await click('full');
  await click('capture');
  await press('Shift+F8');
  assert.deepEqual(await state(),{mouse:false,fullscreen:true,locked:true,corner:false});
  await click('full');
  assert.deepEqual(await state(),{mouse:false,fullscreen:false,locked:false,corner:false});
  await click('full');
  await click('capture');
  await page.evaluate(()=>receive({type:'quit'}));
  assert.equal(await el('edge').isVisible(),false);
  assert.ok(!(await state()).mouse);
  assert.equal(await page.evaluate(()=>requests.at(-1)),'unlock');
});
