export class BrowserSound {
  constructor(send,enabled){
    this.send=send;this.enabled=enabled;this.live=new Map();
  }
  unlock(){
    if(!this.enabled||!window.AudioContext)return;
    if(!this.ctx){
      this.ctx=new AudioContext({latencyHint:'interactive'});
      this.master=this.ctx.createGain();
      this.master.gain.value=.85;
      this.master.connect(this.ctx.destination);
    }
    if(this.ctx.state==='suspended')this.ctx.resume().catch(()=>{});
    for(const s of this.live.values())if(!s.loading&&s.bytes)this.start(s);
  }
  mute(value){
    this.enabled=!value;
    if(!value)this.unlock();
    if(this.master)this.master.gain.value=value?0:.85;
  }
  stop(id){
    const s=this.live.get(id);
    if(!s)return;
    this.live.delete(id);
    if(s.source){s.source.onended=null;try{s.source.stop()}catch{}s.source.disconnect();s.gain.disconnect();s.pan.disconnect()}
  }
  params(s){
    if(!s.source)return;
    const t=this.ctx.currentTime;
    const v=Math.max(s.l,s.r,.0001);
    s.gain.gain.setTargetAtTime(v,t,.01);
    s.pan.pan.setTargetAtTime((s.r-s.l)/v,t,.01);
    s.source.playbackRate.value=Math.min(4,Math.max(.01,s.rate));
  }
  async start(s){
    s.loading=true;
    try{
      const promise=this.ctx.decodeAudioData(s.bytes);s.bytes=null;
      const buffer=await promise;
      if(!this.live.has(s.id))return;
      this.send({type:'audioLength',id:s.id,ms:Math.round(buffer.duration*1000)});
      let offset=s.offset+Math.max(0,performance.now()-s.born)/1000*s.rate;
      if(offset>=buffer.duration&&!s.loop){this.end(s.id);return}
      const src=s.source=this.ctx.createBufferSource();
      src.buffer=buffer;src.loop=!!s.loop;
      if(s.loop&&s.a>=0&&s.b>s.a&&s.b<=buffer.duration){src.loopStart=s.a;src.loopEnd=s.b}
      s.gain=this.ctx.createGain();s.pan=this.ctx.createStereoPanner();
      src.connect(s.pan);s.pan.connect(s.gain);s.gain.connect(this.master);
      this.params(s);
      src.onended=()=>this.end(s.id);
      src.start(0,offset%buffer.duration);
    }catch(e){
      if(!this.warned){this.warned=true;console.warn('Audio playback',e.message)}
      this.stop(s.id);
    }
  }
  end(id){this.stop(id);this.send({type:'audioDone',id})}
  handle(d){
    if(d.op==='stop')return this.stop(d.id);
    if(d.op==='params'){
      const s=this.live.get(d.id);
      if(s){s.l=d.l;s.r=d.r;s.rate=d.rate;this.params(s)}
      return;
    }
    if(d.op!=='begin')return;
    d.born=performance.now();
    if(this.live.size>=80)this.stop(this.live.keys().next().value);
    this.live.set(d.id,d);
    if(this.ctx&&this.enabled)this.start(d);
  }
  close(){for(const id of this.live.keys())this.stop(id);this.ctx?.close().catch(()=>{})}
}
