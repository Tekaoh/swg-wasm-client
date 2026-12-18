// Probe the installed client's pixel programs offline. Only counts and diagnostics
// go to stdout. No asset files are extracted and no game session is needed.
import {readFileSync,openSync,readSync,closeSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {inflateSync} from 'node:zlib';
import {parse,translate} from '../web/shaders.js';
import {makeBrowser} from './browser.mjs';

const root=process.env.GAME_DIR||'local/game';

function entries(){
  const programs=new Map();
  for(const file of readdirSync(root).filter(f=>/^sku\d+_client\.toc$/i.test(f)).sort()){
    const toc=readFileSync(join(root,file));
    if(toc.toString('latin1',0,8)!==' COT1000'||toc.readUInt32LE(8))continue;
    const count=toc.readUInt32LE(12),offset=36+toc.readUInt32LE(32);
    const names=toc.toString('latin1',36,offset).split('\0');
    let start=offset+count*24;
    for(let i=0;i<count;i++){
      const p=offset+24*i;
      const end=toc.indexOf(0,start);
      if(end<0)throw Error('Invalid asset name table');
      const name=toc.toString('latin1',start,end).replaceAll('\\','/').toLowerCase();
      start=end+1;
      if(!name.endsWith('.psh'))continue;
      const archive=names[toc.readUInt16LE(p+2)];
      const size=toc.readUInt32LE(p+16),packed=toc.readUInt32LE(p+20)||size;
      if(!size||size>2**22||packed>2**22||!/^[a-z0-9_ -]+\.tre$/i.test(archive))continue;
      programs.set(name,{archive,offset:toc.readUInt32LE(p+12),size,packed,method:toc[p]});
    }
  }
  return [...programs].sort(([,a],[,b])=>a.archive.localeCompare(b.archive)||a.offset-b.offset);
}
function bytecode({archive,offset,size,packed,method}){
  const fd=openSync(join(root,archive),'r');
  const data=Buffer.alloc(packed);
  try{
    if(readSync(fd,data,0,packed,offset)!==packed)throw Error('Incomplete shader');
  }finally{closeSync(fd);}
  const blob=method===2?inflateSync(data,{maxOutputLength:size}):data;
  if(blob.length!==size||blob.toString('latin1',8,12)!=='PSHP')throw Error('Bad shader container');
  for(let i=24;i+8<=blob.length;){
    const tag=blob.toString('latin1',i,i+4),n=blob.readUInt32BE(i+4);
    if(tag==='PEXE'){
      if((n&3)||n<8||i+8+n>blob.length)throw Error('Invalid program size');
      const bytes=Uint8Array.from(blob.subarray(i+8,i+8+n));
      return new Uint32Array(bytes.buffer);
    }
    i+=8+n;
  }
  throw Error('Missing compiled shader');
}
const failures={},sources=new Map(),profiles={};
const failed=(name,reason)=>(failures[reason]??=[]).push(name);
const shaders=entries();
if(!shaders.length)throw Error('No installed pixel programs found');
for(const [name,entry] of shaders){
  try{
    const code=parse(bytecode(entry));
    const profile=(code.version>>8)+'.'+(code.version&255);
    profiles[profile]=(profiles[profile]||0)+1;
    const {source}=translate(code);
    if(!sources.has(source))sources.set(source,[]);
    sources.get(source).push(name);
  }catch(e){failed(name,e.message);}
}
console.log('Indexed',shaders.length,'pixel programs',profiles,'unique WebGL shaders',sources.size);
const {browser,page}=await makeBrowser();
try{
  const messages=await page.evaluate(sources=>{
    const gl=document.createElement('canvas').getContext('webgl2');
    if(!gl)throw Error('WebGL 2 unavailable');
    return sources.map(source=>{
      const shader=gl.createShader(gl.FRAGMENT_SHADER);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      const issue=gl.getShaderParameter(shader,gl.COMPILE_STATUS)?null:gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      return issue;
    });
  },[...sources.keys()]);
  let i=0;
  for(const names of sources.values()){
    const reason=messages[i++];
    if(reason)for(const name of names)failed(name,reason.trim().slice(0,220));
  }
}finally{await browser.close();}
for(const [reason,names] of Object.entries(failures))
  console.error(reason,names.length,names.slice(0,4));
const count=Object.values(failures).flat().length;
console.log('Compiled',shaders.length-count,'of',shaders.length);
if(count)process.exitCode=1;
