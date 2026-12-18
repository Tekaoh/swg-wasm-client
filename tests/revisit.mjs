// Measure repeat network use and verify browser storage survives a complete
// browser restart. Use a new, disposable profile with no account sign-in.
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {makeBrowser} from './browser.mjs';
import {serveWasm,attachWasm} from '../bridge/server.mjs';
import assets from '../bridge/assets.cjs';

const ip='127.0.0.1';
const meta=JSON.parse(readFileSync(join(assets.out,'manifest.json')));
const expected=meta.additional.reduce((n,x)=>n+x.bytes,0);
const profile=mkdtempSync('/tmp/swg-chromium-');
let authority;
const requests=[];
const server=http.createServer((req,res)=>{
  res.once('finish',()=>{
    if(req.url.startsWith('/wasm/data/')||req.url.startsWith('/wasm/files/')){
      requests.push({name:req.url.split('/').pop(),bytes:Number(res.getHeader('Content-Length')||0)});
    }
  });
  serveWasm(req,res,authority);
});
const bytes=()=>requests.reduce((n,r)=>n+r.bytes,0);
async function visit(first){
  requests.length=0;
  const {browser,page}=await makeBrowser(profile);
  page.removeAllListeners('console');
  const failures=[];
  page.on('pageerror',e=>failures.push(e.message));
  const start=Date.now();
  try{
    await page.setViewportSize({width:1280,height:720});
    await page.goto('http://'+authority+'/wasm#debug',{timeout:35000});
    await page.waitForFunction(expected=>{
      const s=window.inspectGame?.();
      return s?.over||(s?.frames>2&&s.prefetched>=expected);
    },expected,{timeout:120000});
    const state=await page.evaluate(()=>window.inspectGame());
    assert.equal(state.over,false);
    assert.equal(state.storage,true);
    assert.equal(state.packetsOut,0);
    assert.equal(state.gl,0);
    assert.deepEqual(state.errors,[]);
    const worker=page.workers()[0];
    console.log(first?'Cold start':'After browser restart',Date.now()-start,'ms,',bytes(),'bytes transferred',requests.map(r=>r.name));
    if(first){
      assert.ok(requests.some(r=>r.name==='swg.wasm'));
      await page.selectOption('#limit','30');
      await page.selectOption('#quality','1.5');
      const saved=await worker.evaluate(async()=>{
        const folder='/game/profiles/wasm_test/local';
        game.FS.mkdirTree(folder);
        game.FS.writeFile(folder+'/42.uis',new Uint8Array([11,22,33]));
        game.FS.writeFile(folder+'/42.log',new Uint8Array([44]));
        await profiles.flush();
        return profiles.saved;
      });
      assert.equal(saved,1);
    }else{
      assert.equal(state.restored,1);
      assert.equal(await page.inputValue('#quality'),'1.5');
      assert.deepEqual([state.lastDraw.width,state.lastDraw.height],[1920,1080]);
      assert.equal(await page.inputValue('#limit'),'30');
      const values=await worker.evaluate(()=>{
        const base='/game/profiles/wasm_test/local/42';
        return [[...game.FS.readFile(base+'.uis')],game.FS.analyzePath(base+'.log').exists];
      });
      assert.deepEqual(values,[[11,22,33],false]);
    }
    await page.goto('about:blank');
    assert.deepEqual(failures,[]);
  }finally{await browser.close()}
  return bytes();
}
try{
  server.listen(0,ip);await once(server,'listening');
  authority=ip+':'+server.address().port;
  server.on('upgrade',(req,socket)=>{if(req.url!=='/wasm/udp')socket.destroy()});
  attachWasm(server,authority,addr=>addr===ip);
  const cold=await visit(true),repeat=await visit(false);
  console.log('Restored settings and only the permitted profile file. Saved',cold-repeat,'bytes on second start.');
}finally{
  server.close();server.closeAllConnections();
  rmSync(profile,{recursive:true,force:true,maxRetries:3});
}
