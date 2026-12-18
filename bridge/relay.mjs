import dgram from 'node:dgram';
import {WebSocketServer,WebSocket} from 'ws';
const allowed=new Set([44453,44462,44463,44464]);
const protocol='swg-udp-v1';
const live=new Set();
export const relayCount=()=>live.size;
function session(ws,request){
  live.add(ws);
  const flows=new Map();
  let last=Date.now(),budget=3000;
  let alive=true;
  ws.on('pong',()=>alive=true);
  const heartbeat=setInterval(()=>{
    if(!alive)return ws.terminate();
    alive=false;
    if(ws.readyState===WebSocket.OPEN)ws.ping();
  },30000);
  heartbeat.unref();
  const stop=()=>{
    clearInterval(heartbeat);
    for(const flow of flows.values())flow.close();
    flows.clear();live.delete(ws);
  };
  ws.on('close',stop);
  ws.on('error',()=>ws.terminate());
  ws.on('message',(buf,binary)=>{
    if(!binary||buf.length<4||buf.length>8196)return ws.close(1008);
    const now=Date.now();budget=Math.min(3000,budget+(now-last)*2)-1;last=now;
    if(budget<0)return ws.close(1008);
    const id=buf.readUInt16LE(),port=buf.readUInt16LE(2);
    if(!id){
      // The browser can vanish without a final callback. Store only a
      // terminate packet from its own established flow, once per handshake.
      if(buf.length<12||buf.length>38||buf[6]!==0||buf[7]!==5)return ws.close(1008);
      const f=flows.get(port*65536+buf.readUInt16LE(4));
      if(!f?.connected)return ws.close(1008);
      f.goodbye=Buffer.from(buf.subarray(6));return;
    }
    if(!port&&buf.length===4){
      for(const [k,f] of flows)if(f.id===id){flows.delete(k);f.close()}
      return;
    }
    if(!allowed.has(port)||buf.length===4)return ws.close(1008);
    const key=id*65536+port;
    let flow=flows.get(key);
    if(!flow){
      if(flows.size>=12)return ws.close(1008);
      const sock=dgram.createSocket('udp4');
      const prefix=Buffer.from(buf.subarray(0,4));
      flow={id,connected:false,queue:[],close(){
        if(this.closed)return;
        this.closed=true;
        const finish=()=>{try{sock.close()}catch{}};
        if(this.goodbye&&this.connected){
          try{sock.send(this.goodbye,finish);return}catch{}
        }
        finish();
      }};
      flows.set(key,flow);
      sock.on('error',()=>{
        if(flows.get(key)===flow)flows.delete(key);
        flow.close();
      });
      sock.on('message',data=>{
        if(data[0]===0&&data[1]===5)flow.goodbye=null;
        if(ws.readyState!==WebSocket.OPEN||ws.bufferedAmount>2**21||!data.length||data.length>8192)return;
        ws.send(Buffer.concat([prefix,data]),{binary:true,compress:false});
      });
      sock.connect(port,'127.0.0.1',()=>{
        if(flows.get(key)!==flow)return;
        flow.connected=true;
        for(const data of flow.queue)sock.send(data);
        flow.queue=[];
      });
      flow.send=data=>{if(flow.connected)sock.send(data);else if(flow.queue.length<128)flow.queue.push(data)};
    }
    if(buf[4]===0&&(buf[5]===5||buf[5]===1))flow.goodbye=null;
    flow.send(buf.subarray(4));
  });
}
export function attachWasm(server,authority,accept){
  const wss=new WebSocketServer({noServer:true,perMessageDeflate:false,maxPayload:8196,
    handleProtocols:protocols=>protocols.has(protocol)?protocol:false});
  wss.on('connection',session);
  server.on('upgrade',(req,socket,head)=>{
    if(req.url!=='/wasm/udp')return;
    const h=req.headers;
    const origin=(socket.encrypted?'https://':'http://')+authority;
    if(req.method!=='GET'||h.host!==authority||h.origin!==origin||!accept(socket.remoteAddress)||
       h['sec-websocket-protocol']!==protocol||h['sec-websocket-version']!=='13'||live.size>=64){
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');return;
    }
    wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws,req));
  });
}
