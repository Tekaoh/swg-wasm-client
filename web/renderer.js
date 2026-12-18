import {parse,translate,locationFor} from './shaders.js';
import {Texture} from './textures.js';

function compile(gl,type,code){
  const shader=gl.createShader(type);
  gl.shaderSource(shader,code);
  gl.compileShader(shader);
  return shader;
}
function program(gl,vs,ps,cubeMask,renderTargets){
  const v=translate(vs),p=translate(ps,cubeMask,renderTargets);
  const vert=compile(gl,gl.VERTEX_SHADER,v.source),frag=compile(gl,gl.FRAGMENT_SHADER,p.source);
  const object=gl.createProgram();
  gl.attachShader(object,vert);
  gl.attachShader(object,frag);
  gl.linkProgram(object);
  if(!gl.getProgramParameter(object,gl.LINK_STATUS)){
    const info=gl.getShaderInfoLog(vert)+gl.getShaderInfoLog(frag)+gl.getProgramInfoLog(object);
    console.error('WebGL link error',info,v.source,p.source);
    gl.deleteShader(vert);gl.deleteShader(frag);gl.deleteProgram(object);
    throw Error('Shader link failed '+info.slice(0,160));
  }
  gl.deleteShader(vert);gl.deleteShader(frag);
  gl.useProgram(object);
  const loc=name=>gl.getUniformLocation(object,name);
  for(const n of p.samples.keys())gl.uniform1i(loc('s'+n),n);
  return {object,samples:p.samples,attrs:v.attrs,vc:loc('vc[0]'),pc:loc('pc[0]'),bools:loc('bv[0]'),
    nv:v.high*4,np:p.high*4,half:loc('halfPixel'),test:loc('alphaTest'),fog:loc('fogColor')};
}
function declaration(bytes){
  const a=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const elements=[];
  for(let off=0;off<bytes.length;off+=8){
    const stream=a.getUint16(off,true), offset=a.getUint16(off+2,true), type=a.getUint8(off+4);
    const location=locationFor(a.getUint8(off+6),a.getUint8(off+7));
    if(type>4||stream>15||location>15)throw Error('Invalid vertex declaration');
    elements.push({stream,offset,location,size:type===4?4:type+1,color:type===4});
  }
  return elements;
}
const stateDefaults={7:1,8:3,9:2,14:1,19:2,20:1,22:3,23:4,25:8,53:1,54:1,55:1,56:8,
  58:0xffffffff,59:0xffffffff,168:15,171:1,186:1,187:1,188:1,189:8,193:0xffffffff,207:2,208:1,209:1};
const floatBits=new DataView(new ArrayBuffer(4));
function asFloat(n){floatBits.setUint32(0,n);return floatBits.getFloat32(0);}
const normalized=(n,shift)=>((n>>>shift)&255)/255;
const vertices=(mode,n)=>mode===1?n:mode===2?n*2:mode===3?n+1:mode===4?n*3:n+2;

export class Renderer {
  constructor(canvas,testing=false){
    const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:true,stencil:true,
      powerPreference:'high-performance',preserveDrawingBuffer:testing});
    if(!gl)throw Error('WebGL 2 is unavailable. Enable hardware acceleration in your browser.');
    this.gl=gl;
    // Reconnecting uses the existing canvas and context. Keep attribute
    // enables and element buffer bindings scoped to this renderer's lifetime.
    this.vao=gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.ext=gl.getExtension('WEBGL_compressed_texture_s3tc');
    this.aniso=gl.getExtension('EXT_texture_filter_anisotropic');
    this.width=canvas.width;this.height=canvas.height;
    const max=Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE),gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
    const dims=gl.getParameter(gl.MAX_VIEWPORT_DIMS);
    this.maxWidth=Math.min(dims[0],max);this.maxHeight=Math.min(dims[1],max);
    this.frame={w:canvas.width,h:canvas.height,fbo:null};
    this.resources=new Map();
    this.programs=new Map();
    this.samplers=new Map();
    this.errors=new Set();
    this.modes=[0,gl.POINTS,gl.LINES,gl.LINE_STRIP,gl.TRIANGLES,gl.TRIANGLE_STRIP,gl.TRIANGLE_FAN];
    this.blends=[gl.ONE,gl.ZERO,gl.ONE,gl.SRC_COLOR,gl.ONE_MINUS_SRC_COLOR,gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.DST_ALPHA,
      gl.ONE_MINUS_DST_ALPHA,gl.DST_COLOR,gl.ONE_MINUS_DST_COLOR,gl.SRC_ALPHA_SATURATE,gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,
      gl.CONSTANT_COLOR,gl.ONE_MINUS_CONSTANT_COLOR];
    this.equations=[0,gl.FUNC_ADD,gl.FUNC_SUBTRACT,gl.FUNC_REVERSE_SUBTRACT,gl.MIN,gl.MAX];
    this.stencil=[0,gl.KEEP,gl.ZERO,gl.REPLACE,gl.INCR,gl.DECR,gl.INVERT,gl.INCR_WRAP,gl.DECR_WRAP];
    this.rs=new Uint32Array(256);this.ss=new Uint32Array(256);
    this.vc=new Float32Array(256*4);this.pc=new Float32Array(224*4);this.bv=new Int32Array(16);
    this.streams=Array.from({length:16},()=>({}));
    this.textures=new Array(16);
    this.activeAttribs=0;
    this.dynamic=new Set();
    this.vp=[0,0,this.width,this.height];this.clip=[0,0,this.width,this.height];
    gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
    gl.disable(gl.DITHER);
    gl.frontFace(gl.CW);
  }
  supports(width,height){
    return width>0&&height>0&&width<=this.maxWidth&&height<=this.maxHeight;
  }
  // A queued frame may still belong to the previous mode. Switch only
  // when the engine submits the first frame at the new native dimensions.
  resize(width,height){
    const gl=this.gl,canvas=gl.canvas;
    if(!this.supports(width,height))throw Error('Unsupported render target size');
    if(canvas.width!==width)canvas.width=width;
    if(canvas.height!==height)canvas.height=height;
    if(gl.drawingBufferWidth!==width||gl.drawingBufferHeight!==height)
      throw Error('WebGL could not allocate a '+width+' × '+height+' display.');
    this.width=width;this.height=height;
    if(!this.frame.fbo)this.frame={w:width,h:height,fbo:null};
    this.dirty=true;
  }
  rect(view,x,y,w,h){
    const bottom=this.frame.h-y-h;
    if(view)this.gl.viewport(x,bottom,w,h);
    else this.gl.scissor(x,bottom,w,h);
  }
  problem(message){
    if(!this.errors.has(message)&&this.errors.size<24){
      this.errors.add(message);
      console.error('Renderer',message);
    }
  }
  dispose(){
    const gl=this.gl;
    gl.bindVertexArray(null);
    gl.deleteVertexArray(this.vao);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.useProgram(null);
    for(const k of this.resources.keys())this.drop(k);
    for(const {object} of this.programs.values())if(object)gl.deleteProgram(object);
    for(const s of this.samplers.values())gl.deleteSampler(s);
    this.programs.clear();this.samplers.clear();
  }
  drop(id){
    const gl=this.gl,r=this.resources.get(id);
    if(!r)return;
    if(r.kind<=2){this.dynamic.delete(r);gl.deleteBuffer(r.object);}
    else if(r.kind>=6)r.dispose(gl);
    else if(r.kind===3||r.kind===4){
      for(const [key,program] of this.programs)if(program.vs===id||program.ps===id){
        if(program.object)gl.deleteProgram(program.object);
        this.programs.delete(key);
      }
    }
    this.resources.delete(id);
  }
  define(u,p,n,bytes){
    const gl=this.gl,id=u[p],kind=u[p+1],size=u[p+2];
    const r={id,kind};
    if(this.resources.has(id))this.drop(id);
    if(kind===1||kind===2){
      if(size>134217728)throw Error('Invalid buffer length');
      r.size=size;r.format=u[p+3];r.dynamic=!!(u[p+4]&512);
      r.target=kind===1?gl.ARRAY_BUFFER:gl.ELEMENT_ARRAY_BUFFER;
      if(r.dynamic)this.dynamic.add(r);
      r.object=gl.createBuffer();
      gl.bindBuffer(r.target,r.object);
      gl.bufferData(r.target,size,r.dynamic?gl.DYNAMIC_DRAW:gl.STATIC_DRAW);
    }else if(kind===3||kind===4){
      if(n!==5+(size>>>2)||size>262144)throw Error('Invalid shader length');
      try{r.shader=parse(u.subarray(p+5,p+n));}catch(e){this.problem(e.message);}
    }else if(kind===5){
      r.elements=declaration(bytes.subarray((p+5)*4,(p+5)*4+size));
    }else if(kind>=6&&kind<=8){
      this.resources.set(id,new Texture(gl,u.subarray(p,p+n)));
      return;
    }else throw Error('Bad resource type '+kind);
    this.resources.set(id,r);
  }
  bindState(){
    const gl=this.gl,s=this.rs;
    const toggle=(cap,on)=>on?gl.enable(cap):gl.disable(cap);
    const compare=key=>gl.NEVER+Math.max(0,(s[key]||8)-1);
    toggle(gl.DEPTH_TEST,s[7]);gl.depthMask(Boolean(s[14]));gl.depthFunc(compare(23));
    toggle(gl.CULL_FACE,s[22]!==1);
    if(s[22]!==1)gl.cullFace(s[22]===2?gl.FRONT:gl.BACK);
    toggle(gl.BLEND,s[27]);
    if(s[27]){
      const bf=n=>this.blends[s[n]]??gl.ONE;
      const eq=n=>this.equations[s[n]]||gl.FUNC_ADD;
      const col=s[193];
      gl.blendColor(normalized(col,16),normalized(col,8),normalized(col,0),normalized(col,24));
      if(s[206]){
        gl.blendEquationSeparate(eq(171),eq(209));gl.blendFuncSeparate(bf(19),bf(20),bf(207),bf(208));
      }else{
        gl.blendEquation(eq(171));gl.blendFunc(bf(19),bf(20));
      }
    }
    toggle(gl.STENCIL_TEST,s[52]);
    if(s[52]){
      const op=n=>this.stencil[s[n]]||gl.KEEP;
      gl.stencilMask(s[59]);
      gl.stencilFunc(compare(56),s[57],s[58]);
      gl.stencilOp(op(53),op(54),op(55));
      if(s[185]){
        gl.stencilFuncSeparate(gl.BACK,compare(189),s[57],s[58]);
        gl.stencilOpSeparate(gl.BACK,op(186),op(187),op(188));
      }
    }
    const col=s[168];
    gl.colorMask(!!(col&1),!!(col&2),!!(col&4),!!(col&8));
    toggle(gl.POLYGON_OFFSET_FILL,s[195]||s[175]);
    if(s[195]||s[175])gl.polygonOffset(asFloat(s[175]),asFloat(s[195])*16777216);
    toggle(gl.SCISSOR_TEST,s[174]);
    if(s[174]){
      const [x,y,r,b]=this.clip;
      this.rect(false,x,y,Math.max(r-x,0),Math.max(b-y,0));
    }
    this.dirty=false;
  }
  getSampler(i){
    const gl=this.gl,a=this.ss,n=i*16;
    const key=a[n+1]+a[n+2]*8+a[n+3]*64+a[n+5]*512+a[n+6]*4096+a[n+7]*32768+Math.min(a[n+10],8)*262144;
    let s=this.samplers.get(key);
    if(!s){
      s=gl.createSampler();
      const mode=v=>v===2?gl.MIRRORED_REPEAT:v>=3?gl.CLAMP_TO_EDGE:gl.REPEAT;
      gl.samplerParameteri(s,gl.TEXTURE_WRAP_S,mode(a[n+1]));
      gl.samplerParameteri(s,gl.TEXTURE_WRAP_T,mode(a[n+2]));
      gl.samplerParameteri(s,gl.TEXTURE_WRAP_R,mode(a[n+3]));
      const smooth=a[n+6]>=2,mip=a[n+7];
      gl.samplerParameteri(s,gl.TEXTURE_MIN_FILTER,mip===0?(smooth?gl.LINEAR:gl.NEAREST):
        mip===1?(smooth?gl.LINEAR_MIPMAP_NEAREST:gl.NEAREST_MIPMAP_NEAREST):
        (smooth?gl.LINEAR_MIPMAP_LINEAR:gl.NEAREST_MIPMAP_LINEAR));
      gl.samplerParameteri(s,gl.TEXTURE_MAG_FILTER,a[n+5]>=2?gl.LINEAR:gl.NEAREST);
      if(this.aniso&&a[n+6]===3)gl.samplerParameterf(s,this.aniso.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(4,a[n+10]||1));
      this.samplers.set(key,s);
    }
    return s;
  }
  setTarget(id,level,hasDepth){
    const gl=this.gl;
    this.frame=id?this.resources.get(id).framebuffer(gl,level,!!hasDepth):{fbo:null,w:this.width,h:this.height};
    gl.bindFramebuffer(gl.FRAMEBUFFER,this.frame.fbo);
    this.dirty=true;
  }
  clear(u,p,f){
    const gl=this.gl,flags=u[p],col=u[p+1],count=u[p+4];
    let mask=0;
    if(flags&1){gl.colorMask(true,true,true,true);gl.clearColor(normalized(col,16),normalized(col,8),normalized(col,0),normalized(col,24));mask|=gl.COLOR_BUFFER_BIT;}
    if(flags&2){gl.depthMask(true);gl.clearDepth(f[p+2]);mask|=gl.DEPTH_BUFFER_BIT;}
    if(flags&4){gl.stencilMask(255);gl.clearStencil(u[p+3]);mask|=gl.STENCIL_BUFFER_BIT;}
    gl.enable(gl.SCISSOR_TEST);
    if(count){
      for(let i=p+5;i<p+5+count*4;i+=4){
        this.rect(false,u[i],u[i+1],u[i+2]-u[i],u[i+3]-u[i+1]);
        gl.clear(mask);
      }
    }else{
      const [x,y,w,h]=this.vp;
      this.rect(false,x,y,w,h);gl.clear(mask);
    }
    this.dirty=true;
  }
  // D3D uses one rolling buffer for a large number of small writes. Updating
  // it between every pair of draws can force a GPU synchronization each time.
  // Pack the ranges for the frame in submission order and upload them once.
  batch(u,bytes){
    if(!this.dynamic.size)return;
    const gl=this.gl;
    for(const buf of this.dynamic){buf.used=0;buf.reloc=0;buf.batched=false;}
    for(let i=5;i<u.length;){
      const op=u[i++],n=u[i++];
      if(!n||i+n>u.length)throw Error('Truncated graphics packet');
      if(op===17&&u[i+1]&&u[i+5])return;
      if(op===2){
        const buf=this.resources.get(u[i]);
        if(buf?.dynamic){
          const size=u[i+2],offset=buf.used;
          if(size>4*(n-3)||size>buf.size)throw Error('Invalid dynamic range');
          const end=offset+Math.ceil(size/4)*4;
          if(!buf.staging||buf.staging.length<end){
            const next=new Uint8Array(Math.max(65536,2**Math.ceil(Math.log2(end))));
            if(buf.staging)next.set(buf.staging);
            buf.staging=next;
          }
          const at=(i+3)*4;
          buf.staging.set(bytes.subarray(at,at+size),offset);
          buf.used=end;
        }
      }
      i+=n;
    }
    for(const buf of this.dynamic){
      if(!buf.used)continue;
      gl.bindBuffer(buf.target,buf.object);
      gl.bufferData(buf.target,buf.staging,gl.STREAM_DRAW,0,buf.used);
      buf.batched=true;
      buf.packed=true;
      buf.cursor=0;
    }
  }
  draw(mode,indexed,base,start,count){
    const gl=this.gl,r=this.resources;
    const vs=r.get(this.vs),ps=r.get(this.ps),layout=r.get(this.layout);
    if(!vs?.shader||!ps?.shader||!layout?.elements){this.skipped++;this.problem('Incomplete draw bindings');return;}
    let cubeMask=0;
    if(ps.shader.version<512){
      for(let j=0;j<8;j++)if(this.textures[j]?.kind===7)cubeMask|=1<<j;
    }
    let renderTargets=0;
    for(let j=0;j<16;j++)if(this.textures[j]?.flags&1)renderTargets|=1<<j;
    const key=vs.id+'_'+ps.id+'_'+cubeMask+'_'+renderTargets;
    let pr=this.programs.get(key);
    if(!pr){
      try{pr=program(gl,vs.shader,ps.shader,cubeMask,renderTargets);}
      catch(error){this.problem(error.message);pr={object:null};}
      pr.vs=vs.id;pr.ps=ps.id;
      this.programs.set(key,pr);
    }
    if(!pr.object){this.skipped++;return;}
    if(this.dirty)this.bindState();
    gl.useProgram(pr.object);
    if(pr.vc)gl.uniform4fv(pr.vc,this.vc,0,pr.nv);
    if(pr.pc)gl.uniform4fv(pr.pc,this.pc,0,pr.np);
    if(pr.bools)gl.uniform1iv(pr.bools,this.bv);
    gl.uniform2f(pr.half,1/this.vp[2],-1/this.vp[3]);
    const s=this.rs,fc=s[34];
    gl.uniform2i(pr.test,s[15]?s[25]:0,s[24]&255);
    gl.uniform4f(pr.fog,normalized(fc,16),normalized(fc,8),normalized(fc,0),s[28]?1:0);
    for(const [i,kind] of pr.samples){
      const t=this.textures[i];
      gl.activeTexture(gl.TEXTURE0+i);
      const target=kind===3?gl.TEXTURE_CUBE_MAP:kind===4?gl.TEXTURE_3D:gl.TEXTURE_2D;
      gl.bindTexture(target,t&&t.target===target?t.object:null);
      gl.bindSampler(i,this.getSampler(i));
    }
    let active=0,lastBuffer;
    for(const e of layout.elements){
      if(!pr.attrs.has(e.location))continue;
      const stream=this.streams[e.stream];
      if(!stream.buffer)continue;
      const offset=stream.offset+e.offset+(indexed?base:start)*stream.stride+(stream.buffer.reloc||0);
      if(offset<0){this.skipped++;this.problem('Negative vertex offset');return;}
      if(stream.buffer!==lastBuffer){gl.bindBuffer(gl.ARRAY_BUFFER,stream.buffer.object);lastBuffer=stream.buffer;}
      const loc=e.location;
      active|=1<<loc;
      if(!(this.activeAttribs&(1<<loc)))gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc,e.size,e.color?gl.UNSIGNED_BYTE:gl.FLOAT,e.color,stream.stride,offset);
    }
    const disabled=this.activeAttribs&~active;
    if(disabled)for(let j=0;j<16;j++)if(disabled&(1<<j))gl.disableVertexAttribArray(j);
    this.activeAttribs=active;
    const num=vertices(mode,count);
    if(indexed){
      const ib=r.get(this.indices);
      if(!ib){this.skipped++;return;}
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib.object);
      gl.drawElements(this.modes[mode],num,ib.format===102?gl.UNSIGNED_INT:gl.UNSIGNED_SHORT,start*(ib.format===102?4:2)+(ib.reloc||0));
    }else gl.drawArrays(this.modes[mode],0,num);
    this.draws++;
  }
  render(data){
    const gl=this.gl;
    const u=new Uint32Array(data),f=new Float32Array(data),bytes=new Uint8Array(data);
    if(u.length<5||u[0]!==0x31425704)throw Error('Incompatible game frame');
    if(u[2]!==this.width||u[3]!==this.height)this.resize(u[2],u[3]);
    this.draws=0;this.skipped=0;
    this.batch(u,bytes);
    this.textures.fill(null);
    for(const s of this.streams)s.buffer=null;
    this.dirty=true;
    this.rs.fill(0);Object.assign(this.rs,stateDefaults);
    this.ss.fill(0);
    for(let p=5;p<u.length;){
      const op=u[p++],n=u[p++];
      if(!n||p+n>u.length)throw Error('Truncated graphics packet');
      const x=u[p],y=u[p+1],z=u[p+2];
      switch(op){
        case 1:this.define(u,p,n,bytes);break;
        case 2:{
          const buf=this.resources.get(x);
          if(!buf||z>4*(n-3)||y+z>buf.size)throw Error('Invalid buffer update');
          if(buf.batched){
            buf.reloc=buf.cursor-y;
            buf.cursor+=Math.ceil(z/4)*4;
          }else{
            gl.bindBuffer(buf.target,buf.object);
            if(buf.packed){gl.bufferData(buf.target,buf.size,gl.DYNAMIC_DRAW);buf.packed=false;}
            gl.bufferSubData(buf.target,y,bytes,(p+3)*4,z);
          }
          break;
        }
        case 3:{
          const tex=this.resources.get(x);
          if(!tex||z>4*(n-3))throw Error('Invalid texture update');
          try{tex.upload(gl,this.ext,y,bytes.subarray((p+3)*4,(p+3)*4+z));}
          catch(e){this.problem(e.message);}
          break;
        }
        case 4:this.drop(x);break;
        case 5:case 6:{
          const state=op===5?this.rs:this.ss;
          for(let j=p+1;j<p+n;j+=2)state[u[j]]=u[j+1];
          if(op===5)this.dirty=true;
          break;
        }
        case 7:
          this.vp=[x,y,z,u[p+3]];
          this.rect(true,x,y,z,u[p+3]);gl.depthRange(f[p+4],f[p+5]);break;
        case 8:this.clip=[x|0,y|0,z|0,u[p+3]|0];this.dirty=true;break;
        case 9:this.vs=x;this.ps=y;this.layout=z;this.indices=u[p+3];break;
        case 10:{
          const s=this.streams[x];
          s.buffer=this.resources.get(y);s.offset=z;s.stride=u[p+3];break;
        }
        case 11:this.textures[x]=this.resources.get(y);break;
        case 12:case 13:(op===12?this.vc:this.pc).set(f.subarray(p+2,p+n),4*x);break;
        case 14:this.bv.set(u.subarray(p+2,p+n),x);break;
        case 15:break;
        case 16:this.clear(u,p,f);break;
        case 17:this.draw(x,y,z|0,u[p+3],u[p+4]);break;
        case 18:this.setTarget(x,y,z);break;
        case 19:{
          const screen={w:gl.drawingBufferWidth,h:gl.drawingBufferHeight,fbo:null};
          const a=x?this.resources.get(x).framebuffer(gl,y,false):screen;
          const b=z?this.resources.get(z).framebuffer(gl,u[p+3],false):screen;
          gl.disable(gl.SCISSOR_TEST);this.dirty=true;
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER,a.fbo);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,b.fbo);
          if(n===12){
            // Both images are GPU targets. Rectangles use the native
            // top-left convention, including the heat-distortion scissor.
            gl.blitFramebuffer(u[p+4],a.h-u[p+7],u[p+6],a.h-u[p+5],
              u[p+8],b.h-u[p+11],u[p+10],b.h-u[p+9],gl.COLOR_BUFFER_BIT,gl.NEAREST);
          }else if(n===6){
            // A D3D image starts at the top. Flip the temporary framebuffer
            // into game texture order and restore opaque X8 alpha.
            const w=u[p+4],h=u[p+5];
            gl.blitFramebuffer(0,a.h,w,a.h-h,0,0,w,h,gl.COLOR_BUFFER_BIT,gl.NEAREST);
            gl.colorMask(false,false,false,true);gl.clearColor(0,0,0,1);gl.clear(gl.COLOR_BUFFER_BIT);
          }else gl.blitFramebuffer(0,0,a.w,a.h,0,0,b.w,b.h,gl.COLOR_BUFFER_BIT,gl.LINEAR);
          gl.bindFramebuffer(gl.FRAMEBUFFER,this.frame.fbo);break;
        }
        case 20:
          this.textures.fill(null);
          for(const s of this.streams)s.buffer=null;
          break;
        default:throw Error('Unsupported command '+op);
      }
      p+=n;
    }
    return {seq:u[1],width:u[2],height:u[3],draws:this.draws,skipped:this.skipped};
  }
}
