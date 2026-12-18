// Exercise publication against a tiny throwaway tree and a busy test relay.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {mkdtemp,mkdir,copyFile,writeFile,readFile,rm,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('only browser controls can change during a session, including on rollback',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'swg-ui-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const server=createServer((req,res)=>{
    res.writeHead(200,{'Content-Type':'application/json'});
    res.end(JSON.stringify({online:true,busy:false,active:false,players:1}));
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const env={...process.env,SWG_LAN_URL:'http://127.0.0.1:'+server.address().port};
  const run=(...args)=>promisify(execFile)('python3',['-B','tools/publish.py',...args],{cwd:dir,env});
  const hash=data=>createHash('sha256').update(data).digest('hex').slice(0,20);
  const put=(path,body)=>writeFile(join(dir,path),body);
  for(const name of ['tools','bridge','out/web','cache/candidate/web'])await mkdir(join(dir,name),{recursive:true});
  await copyFile(new URL('../tools/publish.py',import.meta.url),join(dir,'tools/publish.py'));
  await put('bridge/assets.cjs','module.exports={manifest:[],version:"v1"}');
  const pages=['index.html','client.js','style.css','keys.js','worker.js'];
  await put('bridge/pages.cjs','module.exports=new Set('+JSON.stringify(pages)+')');
  async function build(path,revision,worker='worker',model='model'){
    const meta={version:'v1',archives:[],pages:{}};
    for(const page of pages){
      const body=page==='worker.js'?worker:revision;
      meta.pages[page]=hash(body);
      await put(path+'/web/'+page,body);
    }
    for(const [key,file] of Object.entries({wasm:'swg.wasm',loader:'swg.js',core:'core.bin',startup:'start.bin'})){
      meta[key]={path:file,bytes:file.length,key:hash(file)};
      await put(path+'/'+file,file);
    }
    await put(path+'/vertex.pack',model);
    await put(path+'/manifest.json',JSON.stringify(meta));
  }
  const content=()=>readFile(join(dir,'out/web/keys.js'),'utf8');
  await build('out','old');
  await build('cache/candidate','new','different');
  await assert.rejects(run('--controls-only'),/manifest changed/);
  await build('cache/candidate','new','worker','other');
  await assert.rejects(run('--controls-only'),/vertex.pack/);
  await build('cache/candidate','new');
  await assert.rejects(run(),/sessions are connected/);
  await run('--controls-only','--check');
  assert.equal(await content(),'old');
  await run('--controls-only');
  assert.equal(await content(),'new');
  const rollback='cache/'+(await readdir(join(dir,'cache'))).find(name=>name.startsWith('rollback-'));
  await assert.rejects(run('--rollback',rollback),/sessions are connected/);
  await run('--controls-only','--rollback',rollback);
  assert.equal(await content(),'old');
  await rm(join(dir,'out'),{recursive:true});
  await run('--offline');
  assert.equal(await content(),'new');
});
