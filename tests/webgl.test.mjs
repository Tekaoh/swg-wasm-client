// Real WebGL regression checks with synthetic data only. No account or game.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {makeBrowser} from './browser.mjs';

test('WebGL draws indexed, batched, scissored and reconnected frames', {timeout:120000},async t=>{
  const {browser,page}=await makeBrowser();
  t.after(()=>browser.close());
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.route('**/*',async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><canvas width="64" height="64"></canvas>'});
    if(!/^\/(renderer|textures|shaders)\.js$/.test(path))return route.fulfill({status:204});
    const contents=await readFile(new URL('../web'+path,import.meta.url));
    await route.fulfill({contentType:'text/javascript',body:contents});
  });
  await page.goto('http://127.0.0.1/');
  const result=await page.evaluate(async()=>{
    const {Renderer}=await import('/renderer.js');
    const canvas=document.querySelector('canvas');
    const result=[];
    const float=x=>new Uint32Array(new Float32Array([x]).buffer)[0];
    let side;
    const words=(...cmds)=>new Uint32Array([0x31425704,8,side,side,0,...cmds.flatMap(([op,...args])=>[op,args.length,...args])]).buffer;
    const vs=[0xfffe0200,0x0200001f,0x80000000,0x900f0000,0x0200001f,0x8000000a,0x900f0001,
      0x02000001,0xc00f0000,0x90e40000,0x02000001,0xd00f0000,0x90e40001,0xffff];
    const ps=[0xffff0200,0x02000001,0x800f0800,0x90e40000,0xffff];
    const objects=[
      [1,11,1,1024,0,512],[1,12,2,128,101,512],
      [1,13,3,vs.length*4,0,0,...vs],[1,14,4,ps.length*4,0,0,...ps],
      [1,15,5,16,0,0,0,3,16<<16,4|(10<<16)]
    ];
    function quad(color,offset){
      const vertices=[[-1,1],[1,1],[1,-1],[-1,-1]].flatMap(([x,y])=>[float(x),float(y),0,float(1),color]);
      return [[2,11,offset,80,...vertices],[2,12,16,12,1<<16,2,3<<16|2],[10,0,11,offset,20],
        [17,4,1,0,8,2,0,4]];
    }
    for(const scale of [1,0.75,1.5,2,1]){
      const r=new Renderer(canvas,true),gl=r.gl;
      side=64*scale;
      const setup=[[18,0,0,1],[7,0,0,side,side,0,float(1)],[16,7,0xff000000,float(1),0,0],
        [9,13,14,15,12],[5,2,22,1,7,0]];
      const pixel=(x,y)=>{
        const out=new Uint8Array(4);
        gl.readPixels(x,y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,out);
        return [...out];
      };
      const a=r.render(words(...objects,...setup,...quad(0xff0000ff,120)));
      const blue=pixel(20,12);
      const b=r.render(words(...setup,...quad(0xffff0000,240),[8,0,0,side,side/2],[5,1,174,1],...quad(0xff00ff00,320)));
      if(gl.drawingBufferWidth!==side||gl.drawingBufferHeight!==side)throw Error('Frame and display sizes differ');
      const lower=pixel(20,12),upper=pixel(20,Math.round(51*scale));
      // A red tangent-space normal selects the second texel after a
      // 3x2 transform. For the reflection test the eye points along Y
      // and the normal along X, so the lookup must select the -Y face.
      const textured=[...vs.slice(0,-1),...Array.from({length:4},(_,i)=>
        [0x02000001,0xe00f0000+i,0xa0e40000+i]).flat(),0xffff];
      const matrix=(row1,row2,row3)=>[12,0,4,...[.5,.5,0,1,...row1,...row2,...row3].map(float)];
      const ps1=(...ops)=>{
        const code=[0xffff0101,...ops,0xffff];
        return [1,23,4,code.length*4,0,0,...code];
      };
      const flat=[1,22,3,textured.length*4,0,0,...textured];
      const normal=[[1,24,6,1,32,0,1,1,1],[3,24,0,4,0xff8080ff]];
      const binding=[9,22,23,15,12];
      r.render(words(...setup,flat,...normal,[1,25,6,2,32,0,2,1,1],
        [3,25,0,16,0xff0000ff,0xff00ff00,0xffff0000,0xffff00ff],
        ps1(66,0xb00f0000,71,0xb00f0001,0xb4e40000,72,0xb00f0002,0xb4e40000,1,0x800f0000,0xb0e40002),
        binding,[11,0,24],[11,2,25],matrix([.75,0,0,0],[.25,0,0,0],[0,0,0,0]),...quad(0xffffffff,120)));
      const detail=pixel(20,12);
      const faces=Array.from({length:6},(_,i)=>[3,26,i,4,i===3?0xffffff00:0xff0000ff]);
      r.render(words(...setup,[1,26,7,1,32,0,1,1,1],...faces,
        ps1(66,0xb00f0000,73,0xb00f0001,0xb4e40000,73,0xb00f0002,0xb4e40000,
          77,0xb00f0003,0xb4e40000,1,0x800f0000,0xb0e40003),
        binding,[11,0,24],[11,3,26],matrix([1,0,0,0],[0,1,0,1],[0,0,1,0]),...quad(0xffffffff,120)));
      const reflected=pixel(20,12);
      // Two instructions share an issue slot. The second reads the red
      // channel of r0 even while the first is about to overwrite it.
      r.render(words(...setup,ps1(1,0x800f0000,0x90e40000,
        1,0x80070000,0x90e40001,0x40000001,0x80080000,0x80000000,
        1,0x80070000,0x80ff0000),binding,...quad(0xff550000,120)));
      const paired=pixel(20,12);
      r.render(words(...[22,23,24,25,26].map(i=>[4,i])));
      // The first material pass should also work after a new canvas connection.
      r.render(words([1,20,6,8,22,1,8,1,1],[1,21,6,8,22,0,8,1,1],
        [20,21],[18,20,0,1],[7,0,0,8,8,0,float(1)],[16,7,0xffaa1000,float(1),0,0],
        [16,1,0xff10bb00,float(1),0,1,0,0,8,4],[19,20,0,21,0,8,8],[18,21,0,0]));
      const top=pixel(2,1),bottom=pixel(2,7);
      // Copy only the top-left corner to the top-right corner of a
      // second GPU surface. Existing destination pixels must survive.
      r.render(words([1,27,6,8,21,1,8,1,1],[18,27,0,0],
        [16,1,0xff0000ee,float(1),0,0],
        [19,20,0,27,0,0,0,3,3,5,0,8,3],[18,27,0,0]));
      const copied=pixel(6,6),unchanged=pixel(6,1);
      r.render(words([18,0,0,1],[4,27]));
      r.render(words([18,0,0,1],[4,20],[4,21],[4,11],[4,12],[4,13],[4,14],[4,15]));
      result.push({a,b,blue,lower,upper,detail,reflected,paired,top,bottom,copied,unchanged,err:gl.getError(),issues:[...r.errors],
        left:r.resources.size,programs:r.programs.size,dynamic:r.dynamic.size});
      r.dispose();
    }
    return result;
  });
  assert.deepEqual(errors,[]);
  for(const item of result){
    assert.deepEqual(item.issues,[]);
    assert.equal(item.err,0);
    assert.equal(item.a.draws,1);
    assert.equal(item.b.draws,2);
    assert.equal(item.a.skipped+item.b.skipped,0);
    assert.deepEqual(item.blue,[0,0,255,255]);
    assert.deepEqual(item.lower,[255,0,0,255]);
    assert.deepEqual(item.upper,[0,255,0,255]);
    assert.deepEqual(item.detail,[0,255,0,255]);
    assert.deepEqual(item.reflected,[0,255,255,255]);
    assert.deepEqual(item.paired,[85,85,85,255]);
    assert.deepEqual(item.top,[16,187,0,255]);
    assert.deepEqual(item.bottom,[170,16,0,255]);
    assert.deepEqual(item.copied,[16,187,0,255]);
    assert.deepEqual(item.unchanged,[0,0,238,255]);
    assert.equal(item.left+item.dynamic+item.programs,0);
  }
});
