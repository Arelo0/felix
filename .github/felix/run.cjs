'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '../..');
const read = name => fs.readFileSync(path.join(root,name),'utf8');
const origin = 'http://127.0.0.1:4186';
function replaceOnce(text, marker, replacement) {
  if (text.split(marker).length !== 2) throw Error('Update test hook: '+marker);
  return text.replace(marker, () => replacement);
}
const scenarios = read('.github/felix/scenarios.js');
const drive = read('.github/felix/drive-mock.js');
const harness = `ready=true;
(async()=>{
  const log=[],pause=()=>new Promise(r=>setTimeout(r,180));
  const check=(ok,label)=>{if(!ok)throw Error(label);log.push(label)};
  try {
    ${scenarios}
    if(log.length<80)throw Error('Incomplete suite');
    window.__felixResult={count:log.length};
  } catch (e) {
    window.__felixResult={error:String(e?.stack||e),count:log.length};
  }
})();`;
const files = {
  'index.html':replaceOnce(read('index.html'),'ready=true;renderRoute();',harness),
  'backup.js':replaceOnce(read('backup.js'),'  return {actions: backupActions',drive+'\n  return {actions: backupActions'),
  'storage.js':replaceOnce(read('storage.js'),"indexedDB.open('FelixApp',1)","indexedDB.open('FelixCI-'+crypto.randomUUID(),1)")
};
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined});
  try {
    const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',timezoneId:'Asia/Tokyo',locale:'ja-JP'});
    // No HTTP server, external requests, persistent profiles or production credentials.
    await ctx.route('**/*',route=>{
      const url=new URL(route.request().url()),name=url.pathname.slice(1);
      if(url.origin!==origin||!/^([a-zA-Z0-9-]+\.(js|css)|index\.html)$/.test(name))return route.abort();
      const type=name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html';
      return route.fulfill({contentType:type+'; charset=utf-8',body:files[name]??read(name)});
    });
    const page=await ctx.newPage();
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(origin+'/index.html',{waitUntil:'domcontentloaded'});
    const result=await page.waitForFunction(()=>window.__felixResult,null,{timeout:90000});
    const {count,error}=await result.jsonValue();
    if(error||errors.length||!(count>=80))throw Error([count+' checks completed',error,...errors].join('\n'));
    console.log('Felix passed '+count+' checks including Direct, fees, gallery and backup/restore.');
  } finally { await browser.close() }
})().catch(e=>{console.error(e);process.exitCode=1});
