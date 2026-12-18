'use strict';
class GameRelay {
  constructor(url){
    this.url=url;this.channels=new Map();
    this.packetsIn=0;this.packetsOut=0;
  }
  async connect(disconnected){
    const ws=this.ws=new WebSocket(this.url,'swg-udp-v1');
    ws.binaryType='arraybuffer';
    ws.onmessage=e=>{
      const v=new DataView(e.data);
      if(v.byteLength<5)return;
      const id=v.getUint16(0,true),port=v.getUint16(2,true);
      const q=this.channels.get(id);
      if(!q||!q.peers.has(port)||q.data.length>4096)return;
      this.packetsIn++;
      q.data.push({port,ip:q.peers.get(port),data:new Uint8Array(e.data,4)});
    };
    await new Promise((resolve,reject)=>{
      ws.onopen=resolve;
      ws.onerror=()=>reject(Error('Could not reach the game relay'));
      ws.onclose=()=>reject(Error('Game relay closed'));
    });
    ws.onclose=disconnected;
  }
  send(id,port,ip,data){
    if(![44453,44462,44463,44464].includes(port)||this.ws.readyState!==1||this.ws.bufferedAmount>2097152)return -1;
    if(!this.channels.has(id))this.channels.set(id,{peers:new Map(),data:[]});
    this.channels.get(id).peers.set(port,ip);
    // A zero word marks this session's own deferred close packet.
    const p=this.staging?2:0;
    const b=new Uint8Array(data.length+4+p),v=new DataView(b.buffer);
    v.setUint16(p,id,true);v.setUint16(p+2,port,true);b.set(data,4+p);
    this.ws.send(b);this.packetsOut++;
    return data.length;
  }
  pending(id){return !!this.channels.get(id)?.data.length}
  take(id){return this.channels.get(id)?.data.shift()}
  close(id){
    if(this.channels.delete(id)&&this.ws.readyState===1){
      const b=new DataView(new ArrayBuffer(4));
      b.setUint16(0,id,true);this.ws.send(b);
    }
  }
  stop(){if(this.ws){this.ws.onclose=null;this.ws.close()}}
}
