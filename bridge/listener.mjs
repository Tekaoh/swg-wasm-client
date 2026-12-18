// Standalone host for the browser client and its same-origin game relay.
import {BlockList,isIPv4} from 'node:net';
import http from 'node:http';
import https from 'node:https';
import {readFileSync} from 'node:fs';

function privatePrefix(address){
  if(!isIPv4(address))return 0;
  const [a,b]=address.split('.').map(Number);
  if(a===10)return 8;
  if(a===172&&b>=16&&b<=31)return 12;
  if(a===192&&b===168)return 16;
  return 0;
}

export function settings(env){
  const host=env.SWG_BIND||'127.0.0.1',port=Number(env.PORT||8910);
  if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid PORT');
  const allow=new BlockList();
  if(host==='127.0.0.1'){
    allow.addAddress(host);
    if(env.SWG_LAN_CIDR)throw Error('Set SWG_BIND to a private IPv4 address for LAN use');
  }else{
    if(!privatePrefix(host))throw Error('SWG_BIND must be 127.0.0.1 or a private IPv4 address');
    const match=/^([0-9.]+)\/(\d{1,2})$/.exec(env.SWG_LAN_CIDR||'');
    const prefix=match&&privatePrefix(match[1]);
    if(!prefix||Number(match[2])<prefix||Number(match[2])>32)
      throw Error('Set SWG_LAN_CIDR to the private subnet allowed to connect');
    allow.addSubnet(match[1],Number(match[2]));
    if(!allow.check(host))throw Error('SWG_BIND must be inside SWG_LAN_CIDR');
  }
  const cert=env.SWG_TLS_CERT,key=env.SWG_TLS_KEY;
  if(!!cert!==!!key)throw Error('Set both SWG_TLS_CERT and SWG_TLS_KEY, or neither');
  const scheme=cert?'https':'http';
  const url=new URL(scheme+'://'+host+':'+port+'/wasm');
  return {host,port,cert,key,url:url.href,authority:url.host,accept:ip=>isIPv4(ip)&&allow.check(ip)};
}

export function gateway(options,{serveWasm,attachWasm}){
  const {accept,authority,cert,key}=options;
  function request(req,res){
    if(!accept(req.socket.remoteAddress)||req.headers.host!==authority)
      return res.writeHead(403).end();
    if(req.url==='/'&&['GET','HEAD'].includes(req.method))
      return res.writeHead(302,{Location:'/wasm','Cache-Control':'no-store'}).end();
    serveWasm(req,res,authority);
  }
  const server=cert?https.createServer({
    cert:readFileSync(cert),key:readFileSync(key),minVersion:'TLSv1.2'
  },request):http.createServer(request);
  server.requestTimeout=15000;
  server.headersTimeout=10000;
  server.on('upgrade',(req,socket)=>{
    if(req.url!=='/wasm/udp')socket.destroy();
  });
  attachWasm(server,authority,accept);
  return server;
}
