// Verify the browser's real file reader, downloads and eviction path at the
// login screen. This never creates a game scene, character or UDP session.
import assert from 'node:assert/strict';
import {makeBrowser} from './browser.mjs';

const base=(process.env.SITE||'http://127.0.0.1:8910/wasm').split('#')[0].replace(/\/$/,'');
const response=await fetch(base+'/manifest.json');
assert.ok(response.ok);
const meta=await response.json();
const samples=process.argv.length>2?process.argv.slice(2):[
  'space_npe_falcon_2','kashyyyk_dead_forest','space_corellia','tatooine'
];
const {browser,page}=await makeBrowser();
page.removeAllListeners('console');
const failures=[];
page.on('pageerror',e=>failures.push(e.message));
page.on('response',res=>{if(!res.ok())failures.push(res.status()+' '+res.url().slice(0,90))});
try{
  await page.setViewportSize({width:1280,height:720});
  await page.goto(base+'#debug');
  await page.waitForFunction(()=>window.inspectGame?.().over||window.inspectGame?.().frames>2,null,{timeout:90000});
  const worker=page.workers()[0];
  for(const name of samples){
    assert.ok(Object.hasOwn(meta.zones,name),'Missing pack for '+name);
    const info=await worker.evaluate(id=>{
      enterTerrain('terrain/'+id+'.trn');
      let local=0,ranges=0,invalid=0;
      const buffers=new Set();
      const before=shelf.misses;
      for(const [archive,file] of shelf.packages){
        for(const span of file.spans){
          if(!span.local)continue;
          ranges++;local+=span.data.length;
          buffers.add(span.data.buffer);
          const read=shelf.read(archive,span.start,span.data.length);
          if(read[0]!==span.data[0]||read.at(-1)!==span.data.at(-1))invalid++;
        }
      }
      return {name:shelf.terrain,bytes:shelf.zoneBytes,buffers:buffers.size,local,ranges,invalid,misses:shelf.misses-before};
    },name);
    const entries=meta.zones[name];
    assert.equal(info.name,name);
    assert.equal(info.bytes,entries.reduce((n,x)=>n+x.bytes,0));
    assert.equal(info.buffers,entries.length);
    assert.equal(info.bytes,info.local+12*info.ranges+4*info.buffers);
    assert.equal(info.invalid,0);
    assert.equal(info.misses,0);
    console.log(name,info.buffers,'files,',info.bytes,'bytes,',info.ranges,'reads');
  }
  const state=await page.evaluate(()=>window.inspectGame());
  assert.equal(state.over,false);
  assert.equal(state.gl,0);
  assert.deepEqual(state.errors,[]);
  assert.equal(state.packetsOut,0);
  assert.deepEqual(failures,[]);
  await page.goto('about:blank');
}finally{await browser.close()}
