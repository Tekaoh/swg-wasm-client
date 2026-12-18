// Developer console for the local WebAssembly build, no desktop-player slot.
import {makeBrowser} from './browser.mjs';
import {createInterface} from 'node:readline';
import {writeFileSync,appendFileSync} from 'node:fs';
const {browser,page}=await makeBrowser();
page.removeAllListeners('console');
const dest=process.env.TEST_LOG||'logs/browser.log';
writeFileSync(dest,'');
page.on('console',m=>{
  if(!m.text().includes('WebGLDriver'))appendFileSync(dest,m.type()+' '+m.text()+'\n');
  if(['error','warning'].includes(m.type())&&!m.text().includes('WebGLDriver'))console.log(m.type(),m.text().slice(0,200));
});
page.on('requestfailed',r=>console.log('Failed',r.url().slice(0,110),r.failure()?.errorText));
page.on('response',r=>{if(!r.ok())console.log('HTTP',r.url().slice(0,90),r.status())});
page.on('worker',w=>console.log('Worker',w.url()));
const url=process.env.SITE||'http://127.0.0.1:8910/wasm#trace';
const wait=n=>page.waitForTimeout(n);
const snap=async (file='snap',ms=200)=>{
  await wait(ms);
  await page.screenshot({path:'logs/'+file+'.png',timeout:15000});
  console.log(file);
};
const state=async()=>console.log(await page.evaluate(()=>({text:document.body.innerText.slice(0,230),...window.inspectGame?.()})));
const trace=async(file='visit')=>{
  await page.evaluate(()=>window.exportReads());
  await page.waitForFunction(()=>window.captureReads,{},{timeout:25000});
  const entries=await page.evaluate(()=>window.captureReads);
  writeFileSync('logs/'+file+'.json',JSON.stringify(entries));
  console.log(file,entries.length);
};
const go=async()=>{
  await page.goto(url,{timeout:30000});
  await page.waitForFunction(()=>document.querySelector('#loading').hidden||!document.querySelector('#retry').hidden,null,{timeout:90000});
  await state();await snap('first',1000);
};
const click=async(x,y,options={})=>page.mouse.click(x,y,{delay:65,...options});
const key=async k=>page.keyboard.press(k,{delay:65});
const type=async text=>page.keyboard.type(text,{delay:32});
await page.setViewportSize({width:1280,height:720});
const io=createInterface({input:process.stdin,terminal:false});
const lines=io[Symbol.asyncIterator]();
const run=async line=>{try{await eval('(async()=>{'+line+'})()')}catch(e){console.error(e.message)} console.log('READY')};
try{
  await run('await go()');
  for await(const line of lines){
    if(line==='exit')break;
    await run(line);
  }
}finally{io.close();process.stdin.pause();await browser.close()}
