// Texture storage keeps the game's top-to-bottom row order. WebGL samplers
// use matching texture coordinates, so static textures need no Y flip.
export const DXT1=0x31545844, DXT2=0x32545844, DXT3=0x33545844, DXT4=0x34545844, DXT5=0x35545844;
function rgb565(c){
  const r=c>>11,g=c>>5&63,b=c&31;
  return [r<<3|r>>2,g<<2|g>>4,b<<3|b>>2,255];
}
export function decompressDXT(data,w,h,format,depth=1){
  const blocks=Math.ceil(w/4)*Math.ceil(h/4)*depth;
  if(data.byteLength!==blocks*(format===DXT1?8:16))throw Error('Invalid compressed texture size');
  const out=new Uint8Array(w*h*depth*4), view=new DataView(data.buffer,data.byteOffset,data.byteLength);
  let p=0;
  const alpha=new Uint8Array(16),values=new Uint8Array(8);
  for(let z=0;z<depth;z++)for(let by=0;by<h;by+=4)for(let bx=0;bx<w;bx+=4){
    if(format===DXT3||format===DXT2){
      for(let j=0;j<16;j++)alpha[j]=((data[p+(j>>1)]>>((j&1)*4))&15)*17;
      p+=8;
    }else if(format===DXT5||format===DXT4){
      const a=data[p],b=data[p+1];
      values[0]=a;values[1]=b;
      const div=a>b?7:5;
      for(let j=1;j<div;j++)values[j+1]=((div-j)*a+j*b)/div;
      if(div===5){values[6]=0;values[7]=255;}
      for(let j=0;j<16;j++){
        const k=p+2+((3*j)>>3);
        alpha[j]=values[((data[k]|(data[k+1]<<8))>>((j*3)&7))&7];
      }
      p+=8;
    }
    const lo=view.getUint16(p,true),hi=view.getUint16(p+2,true);
    const a=rgb565(lo),b=rgb565(hi),c=[0,0,0,255],d=[0,0,0,255];
    if(lo>hi||format!==DXT1){
      for(let j=0;j<3;j++){c[j]=(2*a[j]+b[j])/3;d[j]=(a[j]+2*b[j])/3;}
    }else{
      for(let j=0;j<3;j++)c[j]=(a[j]+b[j])/2;
      d[3]=0;
    }
    const palette=[a,b,c,d];
    let codes=view.getUint32(p+4,true);p+=8;
    for(let i=0;i<16;i++,codes>>>=2){
      const x=bx+(i&3),y=by+(i>>2);
      if(x>=w||y>=h)continue;
      const texel=palette[codes&3],n=4*((z*h+y)*w+x);
      out[n]=texel[0];out[n+1]=texel[1];out[n+2]=texel[2];out[n+3]=format===DXT1?texel[3]:alpha[i];
    }
  }
  return out;
}

export function rgba(data,fmt,pixels){
  if(fmt===32)return data;
  const out=new Uint8Array(pixels*4);
  let p=0;
  for(let i=0;i<pixels;i++){
    let r,g,b,a=255;
    if(fmt===21||fmt===22||fmt===20){b=data[p++];g=data[p++];r=data[p++];if(fmt!==20){if(fmt===21)a=data[p];p++;}}
    else if(fmt===28){r=g=b=255;a=data[p++];}
    else if(fmt===50||fmt===51){r=g=b=data[p++];if(fmt===51)a=data[p++];}
    else if(fmt===26){const x=data[p++]|data[p++]<<8;b=(x&15)*17;g=(x>>4&15)*17;r=(x>>8&15)*17;a=(x>>12)*17;}
    else if(fmt===25||fmt===24){
      const x=data[p++]|data[p++]<<8;
      b=(x&31)*255/31;g=(x>>5&31)*255/31;r=(x>>10&31)*255/31;
      if(fmt===25)a=x>>15?255:0;
    }
    else if(fmt===23){[r,g,b]=rgb565(data[p++]|data[p++]<<8);}
    else throw Error('Unhandled texture format '+fmt);
    const j=i*4;
    out[j]=r;out[j+1]=g;out[j+2]=b;out[j+3]=a;
  }
  return out;
}

export class Texture {
  constructor(gl,info) {
    const [id,kind,width,format,flags,height,depth,levels]=info;
    if(!width||!height||!depth||width>8192||height>8192||depth>512||!levels||levels>16)throw Error('Invalid texture size');
    this.id=id; this.kind=kind;this.width=width;this.height=height;this.depth=depth;
    this.format=format;this.flags=flags;this.levels=levels;
    this.object=gl.createTexture();
    this.target=kind===7?gl.TEXTURE_CUBE_MAP:kind===8?gl.TEXTURE_3D:gl.TEXTURE_2D;
    this.framebuffers=new Map();
    this.initialized=0;
    gl.bindTexture(this.target,this.object);
    gl.texParameteri(this.target,gl.TEXTURE_MAX_LEVEL,levels-1);
    gl.texParameteri(this.target,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(this.target,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  }
  upload(gl,ext,index,data) {
    const level=index%this.levels,face=Math.floor(index/this.levels);
    const w=Math.max(1,this.width>>level),h=Math.max(1,this.height>>level),d=Math.max(1,this.depth>>level);
    const target=this.kind===7?gl.TEXTURE_CUBE_MAP_POSITIVE_X+face:this.target;
    const fmt=this.format;
    gl.bindTexture(this.target,this.object);
    const compressed=fmt>=DXT1&&fmt<=DXT5;
    if(compressed&&ext&&this.kind!==8&&!(this.width&3)&&!(this.height&3)){
      const internal=fmt===DXT1?ext.COMPRESSED_RGBA_S3TC_DXT1_EXT:
        (fmt===DXT2||fmt===DXT3)?ext.COMPRESSED_RGBA_S3TC_DXT3_EXT:ext.COMPRESSED_RGBA_S3TC_DXT5_EXT;
      gl.compressedTexImage2D(target,level,internal,w,h,0,data);
    }else{
      const pixels=compressed?decompressDXT(data,w,h,fmt,d):rgba(data,fmt,w*h*d);
      if(this.kind===8)gl.texImage3D(target,level,gl.RGBA8,w,h,d,0,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      else if(this.framebuffers.size)gl.texSubImage2D(target,level,0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      else gl.texImage2D(target,level,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
    }
    this.initialized++;
  }
  framebuffer(gl,index,withDepth) {
    const key=index*2+Number(withDepth);
    if(!this.framebuffers.has(key)){
      const level=index%this.levels,face=Math.floor(index/this.levels);
      const w=Math.max(1,this.width>>level),h=Math.max(1,this.height>>level);
      const fbo=gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);
      gl.bindTexture(this.target,this.object);
      const view=this.kind===7?gl.TEXTURE_CUBE_MAP_POSITIVE_X+face:this.target;
      if(!this.framebuffers.size){
        gl.texStorage2D(this.target,this.levels,gl.RGBA8,this.width,this.height);
      }
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,view,this.object,level);
      let depth=null;
      if(withDepth){
        depth=gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER,depth);
        gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH24_STENCIL8,w,h);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_STENCIL_ATTACHMENT,gl.RENDERBUFFER,depth);
      }
      this.framebuffers.set(key,{fbo,depth,w,h});
    }
    return this.framebuffers.get(key);
  }
  dispose(gl){
    for(const {fbo,depth} of this.framebuffers.values()){
      gl.deleteFramebuffer(fbo);if(depth)gl.deleteRenderbuffer(depth);
    }
    gl.deleteTexture(this.object);
  }
}
