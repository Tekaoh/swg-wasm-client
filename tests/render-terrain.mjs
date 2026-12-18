// Replay client-generated packets on WebGL 2. The tiny HTTP server exposes
// only a test page, renderer scripts and one fixed fixture on loopback.
import http from 'node:http';
import {once} from 'node:events';
import {createReadStream,readFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {makeBrowser} from './browser.mjs';
const sample=['outdoor','flight'].includes(process.env.SAMPLE)?process.env.SAMPLE:'';
const scratch=join(readFileSync('cache/build-dir','utf8').trim(),'terrain',sample);
const planet=process.argv[2]||'naboo';
assert.match(planet,/^[a-z0-9_]+$/);
const path=join(scratch,planet+'.frames');
const html='<html><head><link rel="icon" href="data:,"></head><body style="margin:0"><canvas width="1280" height="720"></canvas></body></html>';
const server=http.createServer((req,res)=>{
  if(req.url==='/'){
    res.setHeader('Content-Type','text/html');
    return res.end(html);
  }
  if(req.url==='/frames'){
    res.setHeader('Content-Type','application/octet-stream');
    res.setHeader('Content-Length',statSync(path).size);
    return createReadStream(path).pipe(res);
  }
  if(['/renderer.js','/textures.js','/shaders.js'].includes(req.url)){
    res.setHeader('Content-Type','application/javascript');
    return res.end(readFileSync('web'+req.url));
  }
  res.statusCode=404;res.end();
});
const {browser,page}=await makeBrowser();
try{
  page.removeAllListeners('console');
  if(process.env.GL_DIAGNOSTICS)page.on('console',msg=>{if(!msg.text().includes('GPU stall'))console.log(msg.text().slice(0,380))});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  await page.setViewportSize({width:1280,height:720});
  await page.goto('http://127.0.0.1:'+server.address().port+'/');
  const info=await page.evaluate(async ({diagnose,displayTest})=>{
    const {Renderer}=await import('/renderer.js');
    const renderer=new Renderer(document.querySelector('canvas'),true);
    let seq=0;
    if(diagnose){
      const ctx=renderer.gl;
      for(const name of ['drawElements','drawArrays','texImage2D','compressedTexImage2D','texSubImage2D',
        'bufferData','bufferSubData','generateMipmap','framebufferTexture2D','copyTexSubImage2D']){
        const fn=ctx[name].bind(ctx);
        ctx[name]=(...args)=>{
          const v=fn(...args);
          const e=ctx.getError();
          if(e)throw Error(JSON.stringify({seq,op:name,error:e,args:args.map(x=>x?.byteLength?'bytes '+x.byteLength:x)}));
          return v;
        };
      }
    }
    const world={};
    if(displayTest){
      // Observe successful draws, not just the drawing buffer dimensions.
      // A 720p scene presented on a 1440p canvas must fail this check.
      const draw=renderer.draw;
      renderer.draw=function(...args){
        const before=this.draws;
        draw.apply(this,args);
        const {w,h,fbo}=this.frame;
        if(this.draws===before||!fbo||w!==this.width||h!==this.height)return;
        const [x,y,vw,vh]=this.vp;
        if(x||y||vw!==w||vh!==h)return;
        if(!world[h]){
          const actual=this.gl.getParameter(this.gl.VIEWPORT);
          if(actual[2]!==w||actual[3]!==h)throw Error('Incorrect scene viewport');
          world[h]=0;
        }
        world[h]++;
      };
    }
    const data=await (await fetch('/frames')).arrayBuffer();
    const lengths=new DataView(data);
    let last,count=0,skipped=0,gl=0,draws=0;
    for(let p=0;p<lengths.byteLength;){
      const n=lengths.getUint32(p,true);
      p+=4;
      seq=lengths.getUint32(p+4,true);
      last=renderer.render(data.slice(p,p+n));
      if(displayTest){
        const {width,height}=last;
        if(renderer.gl.drawingBufferWidth!==width||renderer.gl.drawingBufferHeight!==height)
          throw Error('Incorrect display dimensions at frame '+seq);
        for(const t of renderer.resources.values()){
          if(t.framebuffers?.size&&t.width>=960&&t.width*9===t.height*16&&t.height!==height)
            throw Error('Stale '+t.width+'x'+t.height+' scene texture after reset to '+height+'p');
        }
      }
      p+=n;
      gl||=renderer.gl.getError();
      skipped+=last.skipped;draws+=last.draws;count++;
    }
    return {count,draws,skipped,last,gl,errors:[...renderer.errors],programs:renderer.programs.size,world};
  },{diagnose:!!process.env.GL_DIAGNOSTICS,displayTest:!!process.env.DISPLAY_TEST});
  console.log(planet,JSON.stringify(info));
  await page.screenshot({path:'logs/'+(sample||'terrain')+'-'+planet+'.png',timeout:50000});
  assert.equal(info.gl,0);
  assert.deepEqual(info.errors,[]);
  assert.equal(info.skipped,0);
  assert.ok(info.last.draws>8&&info.programs>0);
  if(process.env.DISPLAY_TEST)
    for(const h of [540,720,1080,1440])assert.ok(info.world[h]>8,'missing '+h+'p world pass');
}finally{
  await browser.close();server.close();server.closeAllConnections();
}
