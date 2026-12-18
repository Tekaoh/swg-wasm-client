import {chromium} from 'playwright-core';
import {existsSync} from 'node:fs';
export async function makeBrowser(profile){
  const executablePath=process.env.BROWSER_PATH||['/opt/brave.com/brave/brave','/usr/bin/chromium','/usr/bin/google-chrome'].find(p=>existsSync(p));
  const options={executablePath,headless:true,
    args:['--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-timer-throttling','--no-first-run']};
  const browser=profile?await chromium.launchPersistentContext(profile,options):await chromium.launch(options);
  const page=await browser.newPage({viewport:{width:1350,height:835}});
  page.on('pageerror',e=>console.error('JS error',e));
  page.on('console',msg=>console.log(msg.type(),msg.text()));
  page.on('crash',()=>console.error('Browser crashed'));
  return {browser,page};
}
