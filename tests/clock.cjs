// Run the real transport with deterministic clocks and in-memory datagrams.
// One peer is a newly created worker, the other has an unrelated clock.
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const build=require(join(readFileSync('cache/build-dir','utf8').trim(),'clock.js'));
async function check({start=3000,epoch=3000000000,stall=false,drop=false}={}){
  const toServer=[],toClient=[];
  const socket=(input,output,port)=>({
    send(id,dest,ip,data){
      if(!this.staging)output.push({port,ip,data:data.slice()});
      return data.length;
    },
    take(){return input.shift()},
    close(){}
  });
  const server=await build({udp:socket(toServer,toClient,50002)});
  const client=await build({udp:socket(toClient,toServer,50001)});
  server._startClock(0,epoch);
  client._startClock(1,start);
  let first,connected=false,interrupted=false;
  for(let elapsed=0;elapsed<=16000;elapsed+=10){
    server._pollClock(epoch+elapsed);
    if(connected&&toClient.length&&!interrupted){
      interrupted=true;
      if(drop)toClient.shift();
      if(stall){
        // The library rejects echoes processed after a >1s pause.
        elapsed+=1300;
      }
    }
    const stamp=client._pollClock(start+elapsed)>>>0;
    if(!stamp)continue;
    connected=true;
    const error=(stamp-(epoch+elapsed))|0;
    if(Math.abs(error)<=20&&first===undefined)first=elapsed;
    if(first!==undefined)assert.ok(Math.abs(error)<=20,'clock drift after sync: '+error);
  }
  const ms=stall?2700:drop?1500:500;
  assert.ok(connected&&interrupted,'test peers must connect and exchange clock packets');
  assert.ok(first<=ms,'no clock sync within '+ms+' ms, first success at '+first);
  console.log('Clock synchronized at',first,'ms',{start,epoch,stall,drop});
}
(async()=>{
  await check();
  await check({start:45001,epoch:1740000000});
  await check({start:65520,epoch:4294966800});
  await check({drop:true});
  await check({stall:true});
})().catch(e=>{console.error(e.stack||e);process.exitCode=1});
