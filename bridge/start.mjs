import {readFileSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {gateway,settings} from './listener.mjs';

async function start(){
  const options=settings(process.env);
  const out=resolve(process.env.SWG_WASM_OUTPUT||'cache/candidate');
  const file=join(out,'manifest.json');
  if(!existsSync(file))throw Error('Missing '+file+'. Run npm run build before npm start. For a stable release, install it with tools/publish.py first.');
  process.env.SWG_WASM_OUTPUT=out;
  const {default:assets}=await import('./assets.cjs');
  const manifest=JSON.parse(readFileSync(file,'utf8'));
  if(manifest.version!==assets.version)throw Error('The game archives changed. Rebuild before starting.');
  const server=gateway(options,await import('./server.mjs'));
  server.on('error',error=>{console.error(error.message);process.exitCode=1});
  server.listen(options.port,options.host,()=>{
    console.log('SWG browser player at '+options.url);
    if(options.host!=='127.0.0.1')console.log('No web login. Devices on '+process.env.SWG_LAN_CIDR+' can request game assets and connect to the relay.');
  });
}

start().catch(error=>{console.error(error.message);process.exitCode=1});
