// Translate the game's shader-model 1.x and 2.0 tokens into GLSL ES 3.
// No executable text comes over the wire. Operands are bounded register
// indices, swizzles and IEEE-754 literals, and opcodes select local templates.
const channels='xyzw';
const regType=t=>((t>>>28)&7)|((t>>>8)&24);
const regIndex=t=>t&2047;
export const locationFor=(usage,index)=>({
  0:0,1:1,2:2,3:3,4:4,5:7+index,6:15,9:0,10:5+index
})[usage]??15;
const numBuffer=new DataView(new ArrayBuffer(4));
function literal(x){
  numBuffer.setUint32(0,x);
  const v=numBuffer.getFloat32(0);
  if(!Number.isFinite(v))return '0.0';
  return Number.isInteger(v)&&Math.abs(v)<1e19?v+'.0':String(v);
}

const sm1Args={
  0:0,1:2,2:3,3:3,4:4,5:3,6:2,7:2,8:3,9:3,10:3,11:3,12:3,13:3,
  14:2,15:2,16:2,17:3,18:4,19:2,20:3,21:3,22:3,23:3,24:3,31:2,
  64:1,65:1,66:1,67:2,68:2,69:2,70:2,71:2,72:2,73:2,74:2,76:3,77:2,
  78:2,79:2,80:4,81:5,82:2,83:2,84:2,85:2,86:2,87:1,88:4,89:3,90:4,0xfffd:0
};

export function parse(code){
  const version=code[0]&65535, vertex=(code[0]>>>16)===0xfffe;
  const instructions=[],inputs=new Map(),constants=new Map(),samples=new Map();
  if(!vertex&&(code[0]>>>16)!==0xffff)throw Error('Invalid shader version');
  for(let i=1;i<code.length;){
    const token=code[i++],op=token&65535;
    if(op===65535)break;
    if(op===65534){i+=(token>>>16)&32767;continue;}
    const count=version>=0x200?(token>>>24)&15:
      (version===0x104&&(op===64||op===66)?2:sm1Args[op]);
    if(count===undefined||i+count>code.length)throw Error('Invalid shader instruction '+op);
    const args=code.slice(i,i+count);i+=count;
    if(op===31){
      if(regType(args[1])===10)samples.set(regIndex(args[1]),(args[0]>>>27)&15);
      if(vertex&&regType(args[1])===1)
        inputs.set(regIndex(args[1]),locationFor(args[0]&31,(args[0]>>>16)&15));
    }else if(op===81){
      constants.set(regIndex(args[0]),'vec4('+Array.from(args.slice(1),literal).join(',')+')');
    }else if(op!==0&&op!==65533)instructions.push({op,token,args});
  }
  return {version,vertex,instructions,inputs,constants,samples};
}
const prefix='#version 300 es\nprecision highp float;\nprecision highp int;\n';
const varyings=['vec4 col0','vec4 col1',...Array.from({length:8},(_,i)=>'vec4 uv'+i),'float vFog'];
const comparisons=[
  'true','false','a<b','a==b','a<=b','a>b','a!=b','a>=b','true'
];

export function translate(program,cubeMask=0,renderTargets=0) {
  const {version,vertex,instructions,inputs,constants}=program;
  const vs=vertex,sm1=version<0x200;
  const lines=[],locals=new Map(),attrs=new Set(),samples=new Map(program.samples);
  let high=0,usesBool=false;
  function local(name,value='vec4(0.0)'){
    if(!locals.has(name))locals.set(name,value);
    return name;
  }
  function reg(t){
    const k=regType(t),n=regIndex(t);
    if(k===0)return local('r'+n);
    if(k===1){
      if(!vs)return 'col'+n;
      const a=inputs.get(n)??n;
      if(a>15)throw Error('Unexpected vertex input '+a);
      attrs.add(a);
      return 'a'+a+(a===5||a===6?'.bgra':'');
    }
    if(k===2){
      if(constants.has(n))return constants.get(n);
      if(n>=(vs?256:224))throw Error('Float register '+n+' outside shader range');
      high=Math.max(high,n+1);
      return (vs?'vc':'pc')+'['+n+']';
    }
    if(k===3){
      if(vs)return local('addr');
      return local('t'+n,'uv'+n);
    }
    if(k===4)return ['pos','fogVal','ptSize'][n];
    if(k===5)return 'col'+n;
    if(k===6)return 'uv'+n;
    if(k===8)return 'result';
    if(k===9)return local('depthOut');
    if(k===10)return 's'+n;
    if(k===14){usesBool=true;return 'vec4(float(bv['+n+']))';}
    throw Error('Unsupported register '+k+':'+n);
  }
  function src(t){
    let s=reg(t);
    const sw=(t>>>16)&255;
    if(sw!==228)s+='.'+[0,2,4,6].map(i=>channels[(sw>>i)&3]).join('');
    switch((t>>>24)&15){
      case 0:return s;
      case 1:return '(-'+s+')';
      case 2:return '('+s+'-0.5)';
      case 3:return '(0.5-'+s+')';
      case 4:return '(2.0*'+s+'-1.0)';
      case 5:return '(1.0-2.0*'+s+')';
      case 6:return '(1.0-'+s+')';
      case 7:return '(2.0*'+s+')';
      case 8:return '(-2.0*'+s+')';
      case 9:return '('+s+'/'+s+'.z)';
      case 10:return '('+s+'/'+s+'.w)';
      case 11:return 'abs('+s+')';
      case 12:return '(-abs('+s+'))';
      case 13:return '(1.0-'+s+')';
      default:throw Error('Invalid source modifier');
    }
  }
  function sample(n,coord,projected=false,bias=false){
    const kind=samples.get(n)??((cubeMask>>n)&1?3:2);
    samples.set(n,kind);
    let c=coord+(kind===2?'.xy':'.xyz');
    if(projected)c+='/'+coord+'.w';
    // D3D render targets start at the top. Uploaded textures and baked
    // materials already use that convention. Only GPU targets need a flip.
    if(kind===2&&((renderTargets>>n)&1))c='(vec2(0.0,1.0)+vec2(1.0,-1.0)*('+c+'))';
    return 'texture(s'+n+','+c+(bias?','+coord+'.w':'')+')';
  }
  const rows=[];
  let pending;
  for(let i=0;i<instructions.length;i++){
    const {op,args,token}=instructions[i];
    const [dst,u,v,w]=args;
    const a=u===undefined?null:src(u);
    const b=v===undefined||op===66?null:src(v);
    const c=w===undefined?null:src(w);
    let x;
    switch(op){
      case 1:x=a;break;
      case 2:x=a+'+'+b;break;
      case 3:x=a+'-'+b;break;
      case 4:x=a+'*'+b+'+'+c;break;
      case 5:x=a+'*'+b;break;
      case 6:x='vec4(1.0/'+a+'.x)';break;
      case 7:x='vec4(inversesqrt(max(abs('+a+'.x),1.e-30)))';break;
      case 8:x='vec4(dot('+a+'.xyz,'+b+'.xyz))';break;
      case 9:x='vec4(dot('+a+','+b+'))';break;
      case 10:x='min('+a+','+b+')';break;
      case 11:x='max('+a+','+b+')';break;
      case 12:x='vec4(lessThan('+a+','+b+'))';break;
      case 13:x='vec4(greaterThanEqual('+a+','+b+'))';break;
      case 14:case 78:x='vec4(exp2('+a+'.x))';break;
      case 15:case 79:x='vec4(log2(max(abs('+a+'.x),1.e-30)))';break;
      case 16:x='lit('+a+')';break;
      case 17:x='vec4(1.0,'+a+'.y*'+b+'.y,'+a+'.z,'+b+'.w)';break;
      case 18:x='mix('+c+','+b+','+a+')';break;
      case 19:x='fract('+a+')';break;
      case 20:case 21:case 22:case 23:case 24:{
        const dots=[4,3,4,3,2][op-20],sw=op>=22?'.xyz':'';
        x='vec4('+Array.from({length:4},(_,i)=>i<dots?'dot('+a+sw+','+src(v+i)+sw+')':'0.0').join(',')+')';
        break;
      }
      case 32:x='vec4(pow(abs('+a+'.x),'+b+'.x))';break;
      case 33:x='vec4(cross('+a+'.xyz,'+b+'.xyz),1.0)';break;
      case 35:x='abs('+a+')';break;
      case 36:x=a+'*inversesqrt(max(dot('+a+'.xyz,'+a+'.xyz),1.e-30))';break;
      case 37:x='vec4(cos('+a+'.x),sin('+a+'.x),0.0,0.0)';break;
      case 46:x='round('+a+')';break;
      case 64:x=a??'clamp(uv'+regIndex(dst)+',0.0,1.0)';break;
      case 65:lines.push('if(any(lessThan('+reg(dst)+'.xyz,vec3(0.0))))discard;');continue;
      case 66:{
        const n=sm1?regIndex(dst):regIndex(v);
        const coord=a??('uv'+n);
        x=sample(n,coord,!!(token&65536),!!(token&131072));break;
      }
      case 69:x=sample(regIndex(dst),a+'.wxyz');break;
      case 70:x=sample(regIndex(dst),a+'.yzwx');break;
      // Legacy normal maps form a texture address from successive dot
      // products. The pad stages consume coordinates but sample no texture.
      case 71:case 73:{
        const n=regIndex(dst);
        rows.push(n);
        lines.push(local('row'+n)+'.x=dot(uv'+n+'.xyz,'+a+'.xyz);');
        continue;
      }
      case 72:case 74:case 76:case 77:{
        const n=regIndex(dst),count=op===72?1:2;
        if(rows.length!==count||rows.some((r,j)=>r!==n-count+j))
          throw Error('Incomplete shader texture matrix');
        const components=rows.map(r=>'row'+r+'.x');
        components.push('dot(uv'+n+'.xyz,'+a+'.xyz)');
        if(op===72)components.push('0.0');
        const normal=local('normal'+n);
        lines.push(normal+'=vec4('+components.join(',')+',1.0);');
        if(op===76||op===77){
          // texm3x3vspec packs the eye ray in the fourth components.
          const eye=op===76?b+'.xyz':'vec3(uv'+(n-2)+'.w,uv'+(n-1)+'.w,uv'+n+'.w)';
          const v=normal+'.xyz';
          lines.push(v+'=2.0*dot('+v+','+eye+')/max(dot('+v+','+v+'),1.e-30)*'+v+'-'+eye+';');
        }
        x=sample(n,normal);
        rows.length=0;
        break;
      }
      case 80:x='mix('+c+','+b+',greaterThan('+a+',vec4(0.5)))';break;
      case 82:x=sample(regIndex(dst),a);break;
      case 88:x='mix('+c+','+b+',greaterThanEqual('+a+',vec4(0.0)))';break;
      case 90:x='vec4(dot('+a+'.xy,'+b+'.xy)+'+c+'.x)';break;
      default:throw Error('Unsupported '+(vs?'vertex':'pixel')+' shader opcode '+op);
    }
    let mask='';
    for(let i=0;i<4;i++)if(dst&(1<<(16+i)))mask+=channels[i];
    mask=mask&&mask!=='xyzw'?'.'+mask:'';
    const shift=(dst>>>24)&15;
    if(shift)x='('+x+')*'+Math.pow(2,shift>7?shift-16:shift).toFixed(8);
    if(dst&0x100000)x='clamp('+x+',0.0,1.0)';
    const dest=reg(dst)+mask;
    // Shader model 1.x can issue independent RGB and alpha instructions
    // together. Both must read the old register before either result lands.
    if(sm1&&(instructions[i+1]?.token&0x40000000)){
      const temp=local('paired');
      lines.push(temp+'=('+x+');');
      pending=dest+'='+temp+mask+';';
    }else{
      lines.push(dest+'=('+x+')'+mask+';');
      if(pending){lines.push(pending);pending=null;}
    }
  }
  let source=prefix;
  for(const v of varyings)source+=(vs?'out ':'in ')+v+';\n';
  for(const a of attrs)source+='layout(location='+a+') in vec4 a'+a+';\n';
  for(const [n,kind] of samples)source+='uniform highp sampler'+(kind===3?'Cube':kind===4?'3D':'2D')+' s'+n+';\n';
  if(high)source+='uniform vec4 '+(vs?'vc':'pc')+'['+high+'];\n';
  if(usesBool)source+='uniform bool bv[16];\n';
  source+='vec4 lit(vec4 a){return vec4(1.0,max(a.x,0.0),a.x>0.0?pow(max(0.0,a.y),clamp(a.w,-128.0,128.0)):0.0,1.0);}\n';
  if(vs){
    source+='uniform vec2 halfPixel;\nvoid main(){\nvec4 pos=vec4(0.0,0.0,0.0,1.0),fogVal=vec4(1.0),ptSize=vec4(1.0);\n';
    source+='col0=vec4(1.0);col1=vec4(0.0);\n';
    for(let i=0;i<8;i++)source+='uv'+i+'=vec4(0.0,0.0,0.0,1.0);\n';
  }else{
    source+='uniform vec4 fogColor;\nuniform ivec2 alphaTest;\nout vec4 result;\n';
    source+='bool testAlpha(int a,int b,int op){'+comparisons.map((e,i)=>'if(op=='+i+')return '+e+';').join('')+'return true;}\n';
    source+='void main(){\nresult=vec4(0.0);\n';
  }
  for(const [name,value] of locals)source+='vec4 '+name+'='+value+';\n';
  source+=lines.join('\n')+'\n';
  if(vs){
    source+='gl_Position=vec4(pos.xy+pos.w*halfPixel,2.0*pos.z-pos.w,pos.w);\ngl_PointSize=ptSize.x;\n';
    source+='vFog=clamp(fogVal.x,0.0,1.0);col0=clamp(col0,0.0,1.0);col1=clamp(col1,0.0,1.0);\n';
  }else{
    if(sm1)source+='result=r0;\n';
    source+='result=clamp(result,0.0,1.0);\nif(alphaTest.x>0&&!testAlpha(int(result.a*255.0+0.5),alphaTest.y,alphaTest.x))discard;\n';
    source+='if(fogColor.a>0.5)result.rgb=mix(fogColor.rgb,result.rgb,vFog);\n';
  }
  return {source:source+'}\n',samples,attrs,high};
}
