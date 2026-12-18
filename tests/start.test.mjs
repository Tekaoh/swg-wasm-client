import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {request} from 'node:http';
import {gateway,settings} from '../bridge/listener.mjs';
import {attachWasm} from '../bridge/relay.mjs';
import {WebSocket} from 'ws';

test('standalone player is loopback only unless a private subnet is selected',()=>{
  const local=settings({});
  assert.equal(local.url,'http://127.0.0.1:8910/wasm');
  assert.ok(local.accept('127.0.0.1'));
  assert.equal(local.accept('10.8.0.2'),false);
  const lan=settings({SWG_BIND:'10.8.0.21',SWG_LAN_CIDR:'10.8.0.0/24',PORT:'8443',
    SWG_TLS_CERT:'certificate',SWG_TLS_KEY:'key'});
  assert.equal(lan.url,'https://10.8.0.21:8443/wasm');
  assert.ok(lan.accept('10.8.0.195'));
  for(const ip of ['10.8.1.91','127.0.0.1','::1','203.0.113.54'])assert.equal(lan.accept(ip),false);
  assert.equal(settings({PORT:'80'}).authority,'127.0.0.1');
  assert.equal(settings({PORT:'443',SWG_TLS_CERT:'cert',SWG_TLS_KEY:'key'}).authority,'127.0.0.1');
});

test('invalid or overly broad LAN options and incomplete TLS settings fail closed',()=>{
  for(const env of [{SWG_BIND:'0.0.0.0'},{SWG_BIND:'::'},{SWG_BIND:'203.0.113.5'},
    {SWG_BIND:'10.1.0.5'},{SWG_LAN_CIDR:'10.0.0.0/8'},
    {SWG_BIND:'172.31.4.12',SWG_LAN_CIDR:'172.16.0.0/11'},
    {SWG_BIND:'10.2.0.54',SWG_LAN_CIDR:'10.1.0.0/24'},
    {SWG_BIND:'192.168.0.52',SWG_LAN_CIDR:'192.168.0.0/33'},
    {SWG_TLS_CERT:'cert'},{SWG_TLS_KEY:'key'},{PORT:'0'},{PORT:'65536'},{PORT:'8.2'}])
    assert.throws(()=>settings(env));
});

test('standalone host checks HTTP authority and websocket origin with no game data',async t=>{
  const options=settings({});
  const server=gateway(options,{
    serveWasm:(req,res)=>res.writeHead(req.url==='/wasm'?200:404).end(),attachWasm
  });
  server.listen(0,options.host);
  await once(server,'listening');
  t.after(()=>{server.close();server.closeAllConnections()});
  const port=server.address().port;
  const get=(path,host=options.authority)=>new Promise((resolve,reject)=>{
    const req=request({host:options.host,port,path,headers:{host}},res=>{res.resume();resolve(res)});
    req.on('error',reject);req.end();
  });
  const redirect=await get('/');
  assert.equal(redirect.statusCode,302);
  assert.equal(redirect.headers.location,'/wasm');
  assert.equal((await get('/wasm')).statusCode,200);
  assert.equal((await get('/private')).statusCode,404);
  assert.equal((await get('/wasm','other.test')).statusCode,403);
  const socket=origin=>new WebSocket('ws://127.0.0.1:'+port+'/wasm/udp','swg-udp-v1',
    {headers:{host:options.authority},origin,handshakeTimeout:2000});
  await assert.rejects(once(socket('http://other.test'),'open'),/403/);
  const good=socket('http://'+options.authority);
  await once(good,'open');
  good.close();await once(good,'close');
});
