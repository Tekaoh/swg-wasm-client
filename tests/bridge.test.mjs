import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {WebSocket} from 'ws';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {serveWasm,attachWasm} from '../bridge/server.mjs';
import assets from '../bridge/assets.cjs';
const ip='127.0.0.1';
let origin,authority,meta;
const server=http.createServer((req,res)=>serveWasm(req,res,authority));
const get=(path,opts)=>fetch(origin+'/wasm'+path,opts);
before(async()=>{
  server.listen(0,ip);await once(server,'listening');
  authority=ip+':'+server.address().port;
  origin='http://'+authority;
  attachWasm(server,authority,addr=>addr===ip);
  meta=await (await get('/manifest.json')).json();
});
after(()=>{server.close();server.closeAllConnections()});
test('loose client patches include the flight HUD and stay inside game asset folders',()=>{
  const list=new Map(assets.overrides());
  assert.ok(list.get('/game/ui/ui_hud_space.inc')?.includes('buttonEnterSpace'));
  assert.ok(list.has('/game/misc/object_template_crc_string_table.iff'));
  for(const path of list.keys()){
    assert.match(path,/^\/game\/(?:(?:appearance|clientdata|customization|datatables|misc|object|shader|string|texture|ui)\/|defaultlights\.iff$)/);
    assert.doesNotMatch(path,/\.(?:cfg|exe|xml|log|png|opt|ca|inv|uis|dll|txt)$/);
  }
  const files=assets.initialFiles().map(([name])=>name);
  assert.equal(new Set(files).size,files.length);
  assert.ok(!files.some(name=>/\/profiles\/|\/screenshots\/|local_machine_options/i.test(name)));
});
test('player paths use a self-contained browser client',async()=>{
  for(const path of ['','/','/client.js','/keys.js','/worker.js','/udp.js','/audio.js','/shelf.js','/profiles.js',
    '/renderer.js','/textures.js','/shaders.js','/style.css']){
    const r=await get(path);
    assert.equal(r.status,200,path);
    assert.equal(r.headers.get('cache-control'),'no-store');
    assert.equal(r.headers.get('cross-origin-resource-policy'),'same-origin');
    assert.match(r.headers.get('content-security-policy'),/frame-ancestors 'none'/);
    const body=await r.text();
    assert.ok(body.length>100);
    if(path==='')assert.match(body,/src="\/wasm\/client.js"/);
  }
  const state=await (await get('/status')).json();
  assert.equal(state.archives,assets.archives.length);
  assert.equal(state.players,0);
  assert.equal(state.client,'WebAssembly');
  assert.equal(state.renderer,'WebGL2');
});
test('bootstrap sizes, gzip decoding, signatures and immutable URLs',async()=>{
  assert.deepEqual(meta.archives,assets.manifest);
  assert.equal(meta.version,assets.version);
  for(const [name,key] of Object.entries(meta.pages||{})){
    const response=await get('/'+name);
    assert.equal(response.status,200);
    assert.equal(createHash('sha256').update(Buffer.from(await response.arrayBuffer())).digest('hex').slice(0,20),key);
  }
  for(const entry of [meta.wasm,meta.loader,meta.startup,meta.core,...(meta.additional||[]),...Object.values(meta.zones||{}).flat()]){
    const path='/data/'+entry.key+'/'+entry.path;
    const head=await get(path,{method:'HEAD',headers:{'Accept-Encoding':'identity'}});
    assert.equal(head.status,200,path);
    assert.equal(+head.headers.get('content-length'),entry.bytes);
    assert.match(head.headers.get('cache-control'),/private.*immutable/);
    const r=await get(path);
    assert.equal(r.status,200);
    if(entry.gzip)assert.equal(r.headers.get('content-encoding'),'gzip');
    if(entry===meta.wasm)assert.equal(r.headers.get('content-type'),'application/wasm');
    const hash=createHash('sha256');
    let size=0;
    for await(const block of r.body){hash.update(block);size+=block.length}
    assert.equal(size,entry.bytes);
    assert.equal(hash.digest('hex').slice(0,20),entry.key,path);
  }
  assert.ok(WebAssembly.validate(readFileSync(join(assets.out,meta.wasm.path))));
});
test('range access returns only installed archive data',async()=>{
  for(const a of [assets.archives[0],assets.archives[3],assets.archives.at(-1)]){
    const n=Math.min(a.size,777),start=a.size-n;
    const r=await get('/files/'+meta.version+'/'+a.id+'/'+start+'/'+n);
    assert.equal(r.status,200);
    assert.ok(Buffer.from(await r.arrayBuffer()).equals(assets.readPackage(a.name,start,n)));
  }
  for(const path of ['/bridge/assets.cjs','/local.cfg','/../wasm/manifest.json?path=foo','/files/foo',
    '/cache/build-dir','/files/0000000000000000/1/0/1','/data/00000000000000000000/core.bin',
    ...['/1000/0/4','/0/0/0','/0/2147483647/5','/5/0/8388609','/1/-1/4','/1/0/4?file=1'].map(x=>'/files/'+meta.version+x)]){
    const r=await get(path);
    assert.ok([404,416].includes(r.status),path);
  }
  assert.equal((await get('/manifest.json',{method:'POST'})).status,405);
});
const dial=(source,channel='swg-udp-v1')=>new WebSocket('ws://'+authority+'/wasm/udp',channel,{origin:source,handshakeTimeout:3000});
test('relay enforces origin, protocol and fixed game ports',async()=>{
  await assert.rejects(once(dial('http://other.invalid'),'open'),/403/);
  await assert.rejects(once(dial(origin,'other'),'open'),/403/);
  for(const frame of [Buffer.from([1,0,0,0,0]),Buffer.from([0,0,1,0,0,0,2]),Buffer.from([1,0,1,0,1]),'text']){
    const ws=dial(origin);await once(ws,'open');
    assert.equal((await (await get('/status')).json()).players,1);
    const closed=once(ws,'close');ws.send(frame);
    assert.equal((await closed)[0],1008);
  }
  const a=dial(origin),b=dial(origin);
  await Promise.all([once(a,'open'),once(b,'open')]);
  assert.equal((await (await get('/status')).json()).players,2);
  const both=Promise.all([once(a,'close'),once(b,'close')]);
  a.close();b.close();await both;
});
test('media seeks stay inside the selected clip',async t=>{
  const {clipRange}=await import('../bridge/server.mjs');
  assert.deepEqual(clipRange('bytes=0-',91),[0,90]);
  assert.deepEqual(clipRange('bytes=12-128',91),[12,90]);
  assert.deepEqual(clipRange('bytes=-8',91),[83,90]);
  for(const bad of ['bytes=-','bytes=0-3,5-8','bytes=10-9','bytes=-0','bytes=91-','bytes=a-b']){
    assert.equal(clipRange(bad,91),null);
  }
  if(!meta.movies?.length)return t.diagnostic('This build has no installed clips');
  const m=meta.movies[0],url='/data/'+m.key+'/'+m.path;
  const partial=await get(url,{headers:{Range:'bytes=2-15'}});
  assert.equal(partial.status,206);
  assert.equal(partial.headers.get('content-type'),'video/webm');
  assert.equal(partial.headers.get('content-range'),'bytes 2-15/'+m.bytes);
  assert.ok(Buffer.from(await partial.arrayBuffer()).equals(readFileSync(join(assets.out,m.path)).subarray(2,16)));
  const bad=await get(url,{headers:{Range:'bytes='+m.bytes+'-'}});
  assert.equal(bad.status,416);
  assert.equal(bad.headers.get('content-range'),'bytes */'+m.bytes);
  assert.equal((await get('/data/'+m.key+'/unknown.webm')).status,404);
  for(const clip of meta.movies){
    const r=await get('/data/'+clip.key+'/'+clip.path,{method:'HEAD'});
    assert.equal(r.status,200);
    assert.equal(Number(r.headers.get('content-length')),clip.bytes);
    assert.ok(clip.seconds>0);
  }
});
