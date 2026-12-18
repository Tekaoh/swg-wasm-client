import assert from 'node:assert/strict';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';
import {readFileSync} from 'node:fs';
function load(file,binding,extra={}){
  return runInNewContext(readFileSync('web/'+file,'utf8')+'\n'+binding,{Uint8Array,ArrayBuffer,DataView,...extra});
}
function packets(...rows){
  const size=4+rows.reduce((n,r)=>n+12+r[2].length,0);
  const b=new ArrayBuffer(size),v=new DataView(b);
  let p=0;
  function u(i){v.setUint32(p,i,true);p+=4}
  u(rows.length);
  for(const [id,start,chars] of rows){
    u(id);u(start);u(chars.length);
    new Uint8Array(b,p,chars.length).set(chars);
    p+=chars.length;
  }
  return b;
}
test('zone changes release prior assets and preserve common and overlapping ranges',()=>{
  let misses=0;
  class Local {
    open(method,url,sync){
      assert.equal(method,'GET');assert.equal(sync,false);
      assert.equal(url,'/wasm/files/fixture/0/0/100');
    }
    send(){this.status=200;this.response=new Uint8Array(100).fill(7).buffer;misses++}
  }
  const Cache=load('shelf.js','ArchiveShelf',{XMLHttpRequest:Local});
  const area=packets([0,32,[32,33,34,35,36,37]],[0,33,[33]],[0,80,[80,81]]);
  const other=packets([0,55,[55,56]]);
  const c=new Cache({version:'fixture',archives:[{id:0,name:'one',size:100}],zones:{
    a:[{bytes:area.byteLength}],b:[{bytes:other.byteLength}],c:[{bytes:18}]
  }},packets([0,8,[8,9,10]]));
  c.add(packets([0,12,[12,13]]));
  c.enterTerrain('terrain\\A.trn',()=>area);
  assert.equal(c.zoneBytes,area.byteLength);
  assert.deepEqual([...c.read('one',33,5)],[33,34,35,36,37]);
  assert.equal(misses,0);
  let calls=0;
  c.enterTerrain('A',()=>{calls++});assert.equal(calls,0);
  c.enterTerrain('terrain/b.trn',()=>other);
  assert.equal(c.zoneBytes,other.byteLength);
  assert.deepEqual([...c.read('one',32,2)],[7,7]);
  assert.equal(misses,1);
  assert.deepEqual([...c.read('one',55,2)],[55,56]);
  assert.deepEqual([...c.read('one',12,2)],[12,13]);
  assert.deepEqual([...c.read('one',8,3)],[8,9,10]);
  c.enterTerrain('terrain/c.trn',()=>{throw Error('No cache')});
  assert.equal(c.zoneBytes,0);
  assert.deepEqual([...c.read('one',55,2)],[7,7]);
  assert.equal(misses,1);
  assert.equal(c.read('one',100,0).length,0);
  assert.throws(()=>c.read('one',99,2));
  assert.throws(()=>c.read('two',0,1));
  assert.throws(()=>c.add(packets([0,60,[5]],[9,9,[9]])));
  assert.deepEqual([...c.read('one',60,1)],[7]);
});
test('archive reader bounds large requests and retries a short response',()=>{
  const page=65536,cap=8*1024*1024,size=cap+page+7;
  let calls=0;
  class Local {
    open(method,url){
      const parts=url.split('/');
      this.start=Number(parts.at(-2));this.n=Number(parts.at(-1));
      assert.ok(this.n<=cap&&this.start+this.n<=size);
    }
    send(){
      this.status=200;
      this.response=new Uint8Array(++calls===1?3:this.n).fill(this.start/page).buffer;
    }
  }
  const Cache=load('shelf.js','ArchiveShelf',{XMLHttpRequest:Local});
  const c=new Cache({version:'test',archives:[{id:0,name:'one',size}]},packets());
  const data=c.read('one',3,size-3);
  assert.equal(data.length,size-3);
  assert.equal(data[0],0);
  assert.equal(data[cap/2],64);
  assert.equal(data.at(-1),128);
  assert.equal(calls,4);
});
test('profiles persist only small local settings and work without storage permission',async()=>{
  const Profiles=load('profiles.js','BrowserProfiles',{setTimeout,clearTimeout});
  const p=new Profiles();
  const base='/game/profiles/test/local/123';
  for(const ext of ['ca','uis','opt','inp','inv','wpg','cut'])assert.equal(p.permitted(base+'.'+ext),true);
  for(const name of ['../user.cfg','/game/login.cfg',base+'.txt',base+'.log',base+'.mail',base+'.token',
    '/game/profiles/test/../123.ca','/game/profiles/../../123.ca',base+'.opt/another'])assert.equal(p.permitted(name),false);
  assert.equal((await p.open()).length,0);
  const writes=[];
  const fs={mkdirTree(){},writeFile(path,data){writes.push(path)},stat(){return {size:2,mtime:new Date(0)}}};
  p.restore(fs,[
    {path:base+'.uis',bytes:new Uint8Array(2)},
    {path:base+'.inp',bytes:new Uint8Array(2097153)},
    {path:base+'.log',bytes:new Uint8Array(2)}
  ]);
  assert.deepEqual(writes,[base+'.uis']);
  assert.equal(p.count,1);
  await p.flush();
});
