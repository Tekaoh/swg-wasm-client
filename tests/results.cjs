// Cross-check the native fixture, replay log and screenshot for every sample.
// Reads only generated offline test results. No character or traffic logs.
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const assert=require('node:assert/strict');
const dir=join(readFileSync('cache/build-dir','utf8').trim(),'terrain');
const rows=[],totals={};
for(const group of ['cities','outdoor','instances','orbits','flight']){
  const sub=['flight','outdoor'].includes(group)?group:'';
  const stats=totals[group]={tests:0,frames:0,draws:0};
  const inputs=readFileSync(join('tests',group+'.txt'),'utf8').trim().split(/\r?\n/);
  for(const input of inputs){
    const [name,x,z,,view]=input.split(/\s+/);
    assert.match(name,/^[a-z][a-z0-9_]{0,29}$/);
    const key=group+'/'+name;
    const native=JSON.parse(readFileSync(join(dir,sub,name+'.json')));
    assert.equal(native.scene,name.replace(/_[0-9][^_]*$/,''),key);
    if(native.requested)assert.deepEqual(native.requested,['terrain/'+name+'.trn'],key);
    assert.ok(native.ready>=12&&native.position?.every(Number.isFinite),key);
    if(group==='flight'){
      assert.ok(native.shipSpeed>0,key);
      assert.equal(native.flightView,view==='chase'?2:1,key);
    }else{
      assert.ok(Math.abs(native.position[0]-Number(x))<1&&Math.abs(native.position[2]-Number(z))<1,key);
    }
    const line=readFileSync(join('logs',sub,'render-'+name+'.log'),'utf8').trim().split('\n')[0];
    assert.ok(line.startsWith(name+' '),key);
    const gl=JSON.parse(line.slice(name.length+1));
    assert.equal(gl.count,native.frames,key);
    assert.equal(gl.gl,0,key);
    assert.equal(gl.skipped,0,key);
    assert.deepEqual(gl.errors,[],key);
    assert.ok(gl.programs>0&&gl.last.draws>8,key);
    const png=readFileSync(join('logs',(sub||'terrain')+'-'+name+'.png'));
    assert.equal(png.readUInt32BE(0),0x89504e47,key);
    assert.equal(png.readUInt32BE(16),1280,key);
    assert.equal(png.readUInt32BE(20),720,key);
    const row={group,name,frames:gl.count,draws:gl.draws,programs:gl.programs,glError:gl.gl,skipped:gl.skipped};
    if(group==='flight'){row.view=view;row.speed=native.shipSpeed}
    rows.push(row);
    stats.tests++;stats.frames+=gl.count;stats.draws+=gl.draws;
  }
}
console.log(JSON.stringify({terrains:new Set(rows.map(r=>r.name)).size,tests:rows.length,totals,rows},null,2));
