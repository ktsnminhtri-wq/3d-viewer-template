import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import os from 'node:os';
const require=createRequire('C:/Users/Minh Tri/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/runtime.cjs');
const {chromium}=require('playwright');
const ip=os.networkInterfaces()['Wi-Fi'].find(i=>i.family==='IPv4').address;
const base=`http://${ip}:8420`,root='.wrangler/mobile-phase-c1';
const manifest=JSON.parse(await fs.readFile(root+'/manifest.json'));
for(const record of manifest.records){const r=await fetch(base+record.route);assert.equal(r.status,200);assert.equal(createHash('sha256').update(Buffer.from(await r.arrayBuffer())).digest('hex'),record.sha256);}
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const results=[];
try {
 for(const [variant,route] of [['CONTROL',manifest.control],['EXPERIMENT',manifest.experiment]]) {
  const context=await browser.newContext({viewport:{width:1280,height:720}}),page=await context.newPage(),requests=[],errors=[];
  page.on('request',r=>requests.push(r.url()));page.on('pageerror',e=>errors.push(e.message));
  // Desktop verification only; never included in served assets. No extra context.
  await page.addInitScript(()=>{
   const seen=new WeakSet(),records=[];Object.defineProperty(window,'__c1ContextAudit',{value:records});
   const original=HTMLCanvasElement.prototype.getContext;
   HTMLCanvasElement.prototype.getContext=function(type,...args){
    const result=Reflect.apply(original,this,[type,...args]);
    if(result&&['webgl','webgl2','experimental-webgl'].includes(type)&&!seen.has(result)){
     seen.add(result);records.push({type,canvasClass:this.className});
    }
    return result;
   };
  });
  await page.goto(base+route+'?model=/shared/heavy/dist/current/model.glb');
  await page.waitForFunction(()=>document.querySelector('#modelViewer')?.loaded&&window.__instancingCamera?.getBounds()?.source==='metadata',null,{timeout:180000});
  await page.waitForTimeout(2000);
  const initial=await page.evaluate(()=>({orbit:document.querySelector('#modelViewer').getCameraOrbit(),target:document.querySelector('#modelViewer').getCameraTarget(),bounds:window.__instancingCamera.getBounds(),quality:window.__viewerQuality.getState().selectedProfile}));
  await page.mouse.move(650,320);await page.mouse.down();await page.mouse.move(750,350,{steps:8});await page.mouse.up();await page.mouse.wheel(0,-72);
  await page.locator('#isoButton').click();await page.waitForTimeout(1500);assert.equal(await page.evaluate(()=>window.__viewerViewMode.getState().viewMode),'iso');
  await page.locator('#perspectiveButton').click();await page.locator('#resetButton').click();await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(()=>window.__viewerViewMode.getState().viewMode),'perspective');
  await page.setViewportSize({width:1000,height:750});await page.waitForTimeout(1000);await page.setViewportSize({width:1280,height:720});await page.waitForTimeout(6000);
  const state=await page.evaluate(()=>({contexts:window.__c1ContextAudit,overlays:document.querySelectorAll('canvas.sketch-overlay').length,sketchGlobal:!!window.__sketchSpatialModel,cameraGroups:document.querySelectorAll('.camera-group').length,errorVisible:!document.querySelector('#errorPanel').hidden}));
  assert.equal(state.errorVisible,false);assert.equal(state.cameraGroups,3);assert.deepEqual(errors,[]);
  assert.equal(state.overlays,variant==='CONTROL'?1:0);assert.equal(state.sketchGlobal,variant==='CONTROL');
  assert.equal(state.contexts.length,variant==='CONTROL'?2:1);
  if(variant==='EXPERIMENT')assert.ok(!requests.some(u=>/sketch-controller|sketch-spatial-model|three@0.174.0/.test(u)));
  await page.screenshot({path:root+'/'+variant.toLowerCase()+'-desktop.png'});
  results.push({variant,result:'PASS',initial,state,errors,requests});console.log(variant+' PASS '+JSON.stringify(state));await context.close();
 }
 for(const key of ['orbit','target','bounds','quality'])assert.deepEqual(results[0].initial[key],results[1].initial[key]);
 await fs.writeFile(root+'/desktop-smoke.json',JSON.stringify({result:'PASS',base,httpHashes:manifest.records.length,desktopVerificationOnly:true,physicalIPhoneTested:false,results},null,2));
}finally{await browser.close();}
