import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const require=createRequire('C:/Users/Minh Tri/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/runtime.cjs');
const {chromium}=require('playwright');
const root='.wrangler/mobile-phase-a',base='http://192.168.1.10:8420';
const heavy=process.argv.includes('--heavy');
const modelRoute=heavy?'/shared/heavy/dist/current/model.glb':'/shared/dist/current/model.glb';
const evidencePrefix=heavy?'heavy-':'';
const manifest=JSON.parse(await fs.readFile(root+'/manifest.json'));
for(const f of manifest.records) {
  const r=await fetch(base+f.route);assert.equal(r.status,200);
  assert.equal(createHash('sha256').update(Buffer.from(await r.arrayBuffer())).digest('hex'),f.sha256);
}
for(const route of ['/package.json','/.env','/a/../../package.json','/shared/heavy/model.glb','/a/viewer-shell.js']) assert.equal((await fetch(base+route)).status,404);
assert.equal((await fetch(base+'/a/viewer.html',{method:'POST'})).status,405);
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const results=[];
try {
 for(const variant of ['a','b']) {
  const context=await browser.newContext({viewport:{width:1280,height:720}});
  const page=await context.newPage(),errors=[],failedRequests=[],dependencies=[],pending=[],modelResponses=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('requestfailed',r=>failedRequests.push({url:r.url(),error:r.failure()}));
  page.on('response',r=>{if(r.url()===base+modelRoute)modelResponses.push({status:r.status(),length:r.headers()['content-length']});});
  page.on('response',r=>{if(r.url().startsWith('https://unpkg.com/')) pending.push((async()=>{const b=await r.body();dependencies.push({url:r.url(),status:r.status(),sha256:createHash('sha256').update(b).digest('hex')});})());});
  await page.goto(base+'/'+variant+'/viewer.html?model='+modelRoute);
  await page.waitForFunction(()=>document.querySelector('#modelViewer')?.loaded&&window.__sketchSpatialModel&&window.__instancingCamera?.getBounds()?.source==='metadata',null,{timeout:300000});
  await page.waitForTimeout(2000);
  const initial=await page.evaluate(()=>({orbit:document.querySelector('#modelViewer').getCameraOrbit(),target:document.querySelector('#modelViewer').getCameraTarget(),quality:window.__viewerQuality?.getState?.(),bounds:window.__instancingCamera.getBounds(),errorVisible:!document.querySelector('#errorPanel').hidden}));
  assert.equal(initial.errorVisible,false);
  await page.mouse.move(650,320);await page.mouse.down();await page.mouse.move(750,350,{steps:8});await page.mouse.up();
  await page.mouse.wheel(0,-72);await page.waitForTimeout(1500);
  await page.locator('#isoButton').click();await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(()=>window.__viewerViewMode.getState().viewMode),'iso');
  await page.locator('#perspectiveButton').click();await page.locator('#resetButton').click();await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(()=>window.__viewerViewMode.getState().viewMode),'perspective');
  if(variant==='b'){await page.locator('[data-tool=plane]').click();await page.locator('#planeControls').waitFor({state:'visible'});await page.locator('[data-tool=plane]').click();}
  await page.waitForTimeout(5000);await page.screenshot({path:root+'/'+evidencePrefix+variant+'-desktop.png'});
  await Promise.all(pending);assert.deepEqual(errors,[]);
  assert.ok(modelResponses.some(r=>r.status===200&&Number(r.length)===manifest.records.find(f=>f.route===modelRoute).bytes));
  // model-viewer can cancel a redundant initial model fetch; retain it in evidence.
  assert.deepEqual(failedRequests.filter(r=>r.url!==base+modelRoute||r.error?.errorText!=='net::ERR_ABORTED'),[]);
  results.push({variant,result:'PASS',initial,checks:['model load','metadata bounds','orbit','wheel','ISO','Perspective','Reset','idle',...(variant==='b'?['Plane open/close']:[])],errors,failedRequests,modelResponses,dependencies});
  console.log(variant+' desktop PASS');await context.close();
 }
 const deps=r=>r.dependencies.map(d=>d.url+' '+d.sha256).sort();assert.deepEqual(deps(results[0]),deps(results[1]));
 assert.deepEqual(results[0].initial.bounds,results[1].initial.bounds);
 await fs.writeFile(root+'/'+evidencePrefix+'desktop-smoke.json',JSON.stringify({result:'PASS',modelRoute,httpHashChecks:manifest.records.length,allowlist:'PASS',dependenciesIdentical:true,physicalIPhoneTested:false,results},null,2));
}finally{await browser.close();}
