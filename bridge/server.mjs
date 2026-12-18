import {createReadStream,readFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {pipeline} from 'node:stream';
import {relayCount} from './relay.mjs';
import assets from './assets.cjs';
import pages from './pages.cjs';
export {attachWasm} from './relay.mjs';
const {archives,out,version}=assets;
function page(url){
  if(!url.startsWith('/wasm/')&&url!=='/wasm')return null;
  const file=url==='/wasm'||url==='/wasm/'?'index.html':url.slice(6);
  if(!pages.has(file))return null;
  // Keep support for the original pre-bundling build during the first upgrade.
  return manifest().pages?join(out,'web',file):pages.get(file);
}
const types={html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',js:'text/javascript; charset=utf-8',wasm:'application/wasm',webm:'video/webm',bin:'application/octet-stream',json:'application/json'};
// HTMLMediaElement may request an open-ended range, or seek to the end
// to locate the index. Only allow a single range on an indexed movie.
export function clipRange(header,length){
  const m=/^bytes=(\d{0,14})-(\d{0,14})$/.exec(header);
  if(!m||(!m[1]&&!m[2]))return null;
  const start=m[1]?+m[1]:Math.max(0,length-Number(m[2]));
  const end=m[1]&&m[2]?Math.min(+m[2],length-1):length-1;
  return start<=end?[start,end]:null;
}
let prev,stamp=0;
function manifest(){
  const path=join(out,'manifest.json'),st=statSync(path);
  if(prev&&st.mtimeMs===stamp)return prev;
  const value=JSON.parse(readFileSync(path,'utf8'));
  if(value.version!==version)throw Error('Stale bootstrap');
  prev=value;stamp=st.mtimeMs;return value;
}
export function serveWasm(req,res,authority){
  const deny=status=>{res.writeHead(status,{'Cache-Control':'no-store'});res.end();};
  try{
    const tls=!!req.socket.encrypted;
    if(req.headers.host!==authority)return deny(403);
    if(req.method!=='GET'&&req.method!=='HEAD')return deny(405);
    if(req.headers['sec-fetch-site']==='cross-site'&&req.headers['sec-fetch-mode']!=='navigate')return deny(403);
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Cross-Origin-Resource-Policy','same-origin');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','same-origin');
    res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'self' "+(tls?'wss://':'ws://')+authority+"; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
    let path=page(req.url),start=0,n=0,ext;
    const json=value=>{const body=JSON.stringify(value);res.writeHead(200,{'Content-Type':types.json,'Content-Length':Buffer.byteLength(body)});res.end(req.method==='GET'?body:undefined);};
    if(req.url==='/wasm/manifest.json')return json(manifest());
    if(req.url==='/wasm/status')return json({version,players:relayCount(),renderer:'WebGL2',client:'WebAssembly',archives:archives.length});
    const data=/^\/wasm\/data\/([a-f0-9]{20})\/(swg\.js|swg\.wasm|[a-z][a-z0-9_]{0,46}\.(?:bin|webm))$/.exec(req.url);
    const bytes=/^\/wasm\/files\/([0-9a-f]{16})\/(\d{1,4})\/(\d{1,10})\/(\d{1,8})$/.exec(req.url);
    if(data){
      const meta=manifest();
      const asset=[meta.core,meta.startup,meta.wasm,meta.loader,...(meta.additional||[]),...(meta.movies||[]),
        ...Object.values(meta.zones||{}).flat()].find(t=>t.path===data[2]&&t.key===data[1]);
      if(!asset)return deny(404);
      ext=asset.path.split('.').pop();
      path=join(out,asset.path);
      if(ext==='webm'){
        res.setHeader('Accept-Ranges','bytes');
        if(req.headers.range){
          const range=clipRange(req.headers.range,asset.bytes);
          if(!range){
            res.setHeader('Content-Range','bytes */'+asset.bytes);
            return deny(416);
          }
          start=range[0];n=range[1]-start+1;
          res.statusCode=206;
          res.setHeader('Content-Range','bytes '+start+'-'+range[1]+'/'+asset.bytes);
        }
      }
      if(asset.gzip){
        res.setHeader('Vary','Accept-Encoding');
        if(/\bgzip\b/i.test(req.headers['accept-encoding']||'')){
          path+='.gz';res.setHeader('Content-Encoding','gzip');
        }
      }
    }else if(bytes){
      const file=archives[Number(bytes[2])];
      start=Number(bytes[3]);n=Number(bytes[4]);ext='bin';
      if(bytes[1]!==version||!file||n<1||n>8*1024*1024||start+n>file.size)return deny(416);
      path=file.file;
    }
    if(!path)return deny(404);
    if(bytes||data)res.setHeader('Cache-Control','private, max-age=2592000, immutable');
    const length=n||statSync(path).size;
    res.setHeader('Content-Type',types[ext||path.split('.').pop()]);
    res.setHeader('Content-Length',length);
    if(req.method==='HEAD')return res.end();
    pipeline(createReadStream(path,{start,end:start+length-1}),res,()=>{});
  }catch(e){
    if(!res.headersSent)return deny(503);
    res.destroy();
  }
}
