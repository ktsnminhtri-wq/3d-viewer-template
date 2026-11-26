import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const runtime=createRequire('C:/Users/Minh Tri/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/runtime.cjs');
const {chromium}=runtime('playwright');
const root='.wrangler/ui-v1-rollout',api='https://architectural-model-cloud-mvp.kts-nguyentri.workers.dev';
const models=[['5towers','965a4424-7302-447d-8096-0f9bc9f46c7d'],['heavy','5c4db633-ae01-4bc7-b668-62be9e2d20ab']];
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const results=[];
try {
 for(const [fixture,id] of models) {
  for(const mobile of [false,true]) {
   const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:720},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1});
   const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
   const response=await page.goto(`https://app.tri-labs.com/view.html?project=${id}`);assert.equal(response.status(),200);
   await page.waitForURL('**/viewer*',{timeout:60000});
   await page.waitForFunction(()=>document.querySelector('#modelViewer')?.loaded&&window.__sketchSpatialModel&&window.__viewerViewMode,null,{timeout:240000});
   await page.waitForTimeout(2000);
   assert.equal(await page.locator('.sketch-debug').count(),0);
   await page.locator('#isoButton').click();await page.waitForTimeout(1800);assert.equal(await page.evaluate(()=>window.__viewerViewMode.getState().viewMode),'iso');
   await page.locator('#perspectiveButton').click();await page.locator('#resetButton').click();await page.waitForTimeout(1800);assert.equal(await page.evaluate(()=>window.__viewerViewMode.getState().viewMode),'perspective');
   await page.locator('[data-tool=plane]').click();const box=await page.locator('#planeControls').boundingBox();assert.ok(box.x>=0&&box.y>=0&&box.x+box.width<=(mobile?390:1280)&&box.y+box.height<=(mobile?844:720));
   await page.locator('[data-tool=plane]').click();await page.screenshot({path:`${root}/${fixture}-${mobile?'mobile':'desktop'}-share.png`});
   assert.deepEqual(errors,[]);results.push({fixture,projectId:id,publicShare:'PASS',normalViewer:'PASS',mobileSimulation:mobile,physicalDevice:false,modeResetPlane:'PASS',errors});
   console.log(fixture+' public share '+(mobile?'simulated mobile':'desktop')+' PASS');await context.close();
  }
 }
 const page=await browser.newPage({viewport:{width:1280,height:720}});
 await page.goto('https://app.tri-labs.com/viewer.html?model='+encodeURIComponent(api+'/api/projects/'+models[0][1]+'/model')+'&penDebug=1');
 await page.waitForFunction(()=>document.querySelector('#modelViewer')?.loaded&&window.__sketchSpatialModel,null,{timeout:240000});
 assert.equal(await page.locator('.sketch-debug').count(),1);
 await page.locator('.sketch-debug [data-sketch-action=new-guide]').click();await page.locator('.sketch-debug [data-guide-source=face]').click();
 assert.equal(await page.evaluate(()=>window.__sketchSpatialModel.getGuideCreationState().pending),true);
 const hit=await page.evaluate(()=>{const v=document.querySelector('#modelViewer');for(let y=280;y<500;y+=25)for(let x=500;x<960;x+=25)if(v.positionAndNormalFromPoint(x,y))return{x,y};throw Error('No HIT');});
 await page.mouse.click(hit.x,hit.y);assert.equal(await page.evaluate(()=>window.__sketchSpatialModel.getTracePlanes().length),1);
 results.push({debugFlag:'PASS',debugGuideDelegation:'PASS'});
 await fs.writeFile(root+'/share-mobile-smoke.json',JSON.stringify({result:'PASS',results},null,2));
}finally{await browser.close();}
