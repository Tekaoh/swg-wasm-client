// Test the original client's single-player terrain path in a private copy.
// The test module never opens a socket or loads a saved account profile.
const {readFileSync,writeFileSync,openSync,writeSync,closeSync,mkdirSync}=require('node:fs');
const {join}=require('node:path');
const assert=require('node:assert/strict');
const assets=require('../bridge/assets.cjs');
const root=join(readFileSync('cache/build-dir','utf8').trim(),'terrain');
const flight=process.env.SAMPLE==='flight';
const chase=flight&&process.env.CAMERA==='chase';
const scratch=flight?join(root,'flight'):process.env.SAMPLE==='outdoor'?join(root,'outdoor'):root;
mkdirSync(scratch,{recursive:true});
const build=require(join(flight?scratch:root,'swg.js'));
const [planet='naboo',x='-4888',z='4145',y='5']=process.argv.slice(2);
if(!/^[a-z0-9_]+$/.test(planet)||![x,y,z].every(v=>Number.isFinite(+v)))throw Error('Expected scene [x z y]');
const config=[
  '[ClientGame]','groundScene=terrain/'+planet+'.trn',
  'avatarSelection=object/creature/player/shared_bothan_male.iff',
  'singlePlayerStartLocationX='+x,'singlePlayerStartLocationZ='+z,'singlePlayerStartLocationY='+y,
  'disableCutScenes=true','[ClientTerrain]','environmentStartTime='+(process.env.SAMPLE==='outdoor'?2400:300)
].join('\n');
const trace=[];
const disk=process.env.RECORD?openSync(join(scratch,planet+'.frames'),'w',0o600):null;
// Initialize at a nondefault mode and reset a live world (including post
// processing) several times. Include a second visit to the same mode.
const heights=process.env.DISPLAY_TEST?[1080,1440,540,720,1440,1080,720]:null;
let height=720;
function setDisplay(h){
  assert.equal(game._webResize(h*16/9,h),1);
  height=h;
}
let drawn=0,total=0,largest=0,count=0,game;
function drawFrame(data){
  if(heights){
    const header=new Uint32Array(data,0,5);
    assert.deepEqual([header[2],header[3]],[height*16/9,height],'native frame header');
  }
  ++drawn;
  total+=data.byteLength;
  largest=Math.max(data.byteLength,largest);
  if(disk!==null){
    const length=Buffer.alloc(4);
    length.writeUInt32LE(data.byteLength);
    writeSync(disk,length);writeSync(disk,Buffer.from(data));
  }
}
function readPackage(name,start,n){
  trace.push([assets.packages.get(name).id,start,n]);
  return assets.readPackage(name,start,n);
}
const stamp=performance.now();
async function run(){
  const requested=[];
  game=await build({print:console.log,printErr:console.error,packages:assets.packages,readPackage,drawFrame,
    enterTerrain:file=>requested.push(file.toLowerCase().replaceAll('\\','/'))});
  const fs=game.FS;
  for(const [p,data] of assets.initialFiles()){
    fs.mkdirTree(p.slice(0,p.lastIndexOf('/')));fs.writeFile(p,data);
  }
  fs.chdir('/game');
  fs.writeFile('user.cfg',fs.readFile('user.cfg',{encoding:'utf8'})+'\n'+config+'\n');
  if(heights){
    setDisplay(heights[0]);
    assert.equal(game._webResize(1279,720),0);
    assert.equal(game._webResize(8192,4608),0);
  }
  assert.equal(game._webInit(),1);
  const goal=heights?heights.length*4:Number(process.env.FRAMES||60);
  let stable=0,mounted=false;
  for(;count<goal+200&&stable<goal;count++){
    if(heights&&stable>0&&stable%4===0)setDisplay(heights[stable/4]);
    assert.equal(game._webFrame(),1);
    if(!game._webLoading()&&game._webPosition()){
      ++stable;
      if(flight&&stable===2&&!mounted){
        assert.equal(game._testMount(),1,'pilot station transfer');
        mounted=true;stable=0;
      }else if(flight&&mounted&&stable===3){
        assert.equal(game._testThrottle(0.75),1,'player flight controller');
      }
      if(chase&&mounted&&stable>=3&&stable<=6)game._webMouse(640,360,0,0,-120);
    }
    if(count%20===0)console.log('scene',game.UTF8ToString(game._webScene()),'frame',count,drawn,'draw packets',stable,'ready');
    await new Promise(resolve=>setTimeout(resolve,10));
  }
  const scene=game.UTF8ToString(game._webScene()),pos=game._webPosition()>>>2;
  const position=pos?Array.from(game.HEAPF32.subarray(pos,pos+3)):null;
  const report={scene,requested,position,frames:drawn,ready:stable,reads:trace.length,heap:game.HEAPU8.byteLength,largest,total,ms:Math.round(performance.now()-stamp)};
  if(flight){report.shipSpeed=game._testSpeed();report.flightView=game._testView()}
  console.log('RESULT',JSON.stringify(report));
  // Game::calculateNonInstanceSceneId removes the trailing instance number.
  // Check the actual .trn request as well, so loading the base file by
  // mistake cannot pass the test for a numbered variant.
  assert.deepEqual(requested,['terrain/'+planet+'.trn']);
  assert.equal(scene,planet.replace(/_[0-9][^_]*$/,''));
  assert.ok(drawn>1&&position&&position.every(Number.isFinite));
  assert.equal(stable,goal);
  if(flight){
    assert.ok(report.shipSpeed>0,'ship must accelerate');
    assert.equal(report.flightView,chase?2:1,'flight camera');
  }
  writeFileSync(join(scratch,planet+'.json'),JSON.stringify(report));
}
run().catch(err=>{console.error('Failed',err.stack||err);process.exitCode=1}).finally(()=>{
  if(disk!==null)closeSync(disk);
  if(trace.length)writeFileSync(join(scratch,planet+'-reads.json'),JSON.stringify(trace));
});
