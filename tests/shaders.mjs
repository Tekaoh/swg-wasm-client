import {readFileSync} from 'node:fs';
import {parse,translate} from '../web/shaders.js';
import {makeBrowser} from './browser.mjs';
const pack=readFileSync((process.env.SWG_WASM_OUTPUT||'cache/candidate')+'/vertex.pack'),sources=new Map(),errors=[];
let count=0;
for(let i=0;i<pack.length;){
  const n=pack.readUInt32LE(i),s=pack.readUInt32LE(i+4);
  i+=8;
  const key=pack.toString('utf8',i,i+n);
  i+=n;
  const array=new Uint32Array(Uint8Array.from(pack.subarray(i,i+s)).buffer);
  i+=s;count++;
  try{
    const program=parse(array);
    if(!program.vertex)throw Error('Expected vertex shader');
    const {source}=translate(program);
    sources.set(source,key);
  }catch(e){errors.push([key,e.message])}
}
const {browser,page}=await makeBrowser();
try{
  const failures=await page.evaluate(sources=>{
    const gl=document.createElement('canvas').getContext('webgl2');
    if(!gl)throw Error('WebGL 2 unavailable');
    return sources.map(source=>{
      const shader=gl.createShader(gl.VERTEX_SHADER);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      const issue=gl.getShaderParameter(shader,gl.COMPILE_STATUS)?null:gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      return issue;
    });
  },[...sources.keys()]);
  const names=[...sources.values()];
  failures.forEach((error,i)=>{if(error)errors.push([names[i],error])});
  console.log({count,unique:sources.size,errors:errors.length});
  if(errors.length)console.error(errors.slice(0,6));
  if(!sources.size||errors.length)process.exitCode=1;
}finally{await browser.close()}
