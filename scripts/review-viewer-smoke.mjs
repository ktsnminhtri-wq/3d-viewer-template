import {createRequire} from 'node:module';
const require=createRequire('C:/Users/Minh Tri/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/runtime.cjs');
const {chromium}=require('playwright');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--use-gl=angle','--use-angle=swiftshader']});
const errors=[]; const page=await browser.newPage({viewport:{width:1280,height:720}});page.on('pageerror',e=>errors.push(e.message));
try {await page.goto('http://localhost:8000/',{waitUntil:'domcontentloaded',timeout:30000});await page.waitForFunction(()=>document.querySelector('#modelViewer')?.loaded,null,{timeout:180000});await page.screenshot({path:'reports/review-day-viewer.png'});console.log(JSON.stringify({loaded:true,theme:await page.locator('html').getAttribute('data-theme'),errors}));}finally{await browser.close();}
