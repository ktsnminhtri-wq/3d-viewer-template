import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const runtime=createRequire('C:/Users/Minh Tri/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/runtime.cjs');
const {chromium}=runtime('playwright');
const root='.wrangler/ui-v1-rollout';
const heavy=new URL((await fs.readFile(root+'/heavy-url.txt','utf8')).trim());
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const results=[];
try {
 for(const fixture of ['5towers','heavy']) {
  const page=await browser.newPage({viewport:{width:1280,height:720},hasTouch:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  let modelURL;
  if(fixture==='heavy')modelURL=heavy.searchParams.get('model');
  else if(process.env.UI_LIVE_5TOWERS)modelURL=process.env.UI_LIVE_5TOWERS;
  else {
   modelURL='https://viewer-smoke.invalid/5towers/model.glb';
   const glb=await fs.readFile('experimental/large-model-viewer/artifact/instanced.glb');
   const metadata=JSON.parse(await fs.readFile('experimental/camera-audit/5towers/metadata.json'));
   const j=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)).toString());metadata.extensions={used:j.extensionsUsed||[],required:j.extensionsRequired||[]};
   await page.route('https://viewer-smoke.invalid/5towers/*',route=>route.fulfill({status:200,headers:{'Access-Control-Allow-Origin':'*'},contentType:route.request().url().endsWith('.glb')?'model/gltf-binary':'application/json',body:route.request().url().endsWith('.glb')?glb:JSON.stringify(metadata)}));
  }
  const url=new URL('https://app.tri-labs.com/viewer.html');url.searchParams.set('model',modelURL);url.searchParams.set('uiSmoke','20261011');
  await page.goto(url.href);
  await page.waitForFunction(()=>document.querySelector('#modelViewer')?.loaded&&window.__sketchSpatialModel&&window.__instancingCamera?.getBounds(),null,{timeout:180000});
  await page.waitForTimeout(6000);
  assert.equal(await page.locator('.sketch-debug').count(),0);
  const hit=await page.evaluate(()=>{const v=document.querySelector('#modelViewer');for(let y=280;y<500;y+=25)for(let x=500;x<960;x+=25)if(v.positionAndNormalFromPoint(x,y))return{x,y};throw Error('No HIT');});
  const panel=page.locator('#planeControls');await page.locator('[data-tool=plane]').click();await panel.locator('[data-guide-source=face]').click();await page.mouse.click(hit.x,hit.y);
  assert.equal(await page.evaluate(()=>window.__sketchSpatialModel.getTracePlanes().length),1);
  const draw=()=>page.evaluate(p=>{const v=document.querySelector('#modelViewer');for(let i=0;i<9;i++)v.dispatchEvent(new PointerEvent(i===0?'pointerdown':i===8?'pointerup':'pointermove',{bubbles:true,cancelable:true,pointerType:'pen',pointerId:77,button:0,buttons:i===8?0:1,pressure:i===8?0:.5,clientX:p.x+i*2,clientY:p.y}));},hit);
  await draw();assert.equal(await page.evaluate(()=>window.__sketchSpatialModel.getStrokes().length),1);
  await panel.locator('[data-sketch-action=undo]').click();assert.equal(await page.evaluate(()=>window.__sketchSpatialModel.getStrokes().length),0);
  await panel.locator('[data-sketch-support=surface]').click();await draw();assert.equal(await page.evaluate(()=>window.__sketchSpatialModel.getStrokes()[0].referenceType),'surface');
  await panel.locator('[data-sketch-action=clear]').click();assert.equal(await page.evaluate(()=>window.__sketchSpatialModel.getStrokes().length),0);
  await panel.locator('[data-sketch-support=plane]').click();
  const offset=await page.evaluate(()=>{const api=window.__sketchSpatialModel,s=document.querySelector('#planeControls [data-guide-offset] input'),before=api.getTracePlanes()[0].origin;s.value=Number(s.max)*.05;s.dispatchEvent(new Event('input'));return{before,after:api.getTracePlanes()[0].origin};});assert.notDeepEqual(offset.before,offset.after);
  await page.locator('[data-tool=plane]').click();
  let harness=await fs.readFile('scripts/school-blocker-harness.js','utf8');
  harness=harness.replace("'./regression/school/metadata.json'",JSON.stringify(new URL('./metadata.json',modelURL).href));
  harness=harness.replace("fixture:'school'",`fixture:'${fixture}'`).replace("const r=await fetch('./school-blocker-report',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(report)});if(!r.ok)throw Error('Save failed');","window.__liveSmokeReport=report;");
  harness=harness.replace("await action('resetButton','reset-before-face');",`await action('resetButton','reset-before-face');async function wheelCheck(label){snapshot(label+'-before');const h=hitPoint();internal('input').dispatchEvent(new WheelEvent('wheel',{clientX:h.x,clientY:h.y,deltaY:-72,deltaMode:0,bubbles:true,composed:true,cancelable:true}));await wait(6000);snapshot(label+'-after');}await wheelCheck('perspective-wheel');await action('isoButton','iso-before-wheel');await wheelCheck('iso-wheel');await action('resetButton','reset-after-wheels');`);
  await page.addScriptTag({type:'module',content:harness+'\nwindow.__liveHarnessReady=true;'});
  await page.waitForFunction(()=>window.__liveHarnessReady,null,{timeout:60000});
  console.log(fixture+' Guide/Offset/Undo/Clear PASS; camera harness ready');
  await page.locator('#schoolRun').click();
  await page.waitForFunction(()=>window.__liveSmokeReport||document.querySelector('#schoolStatus')?.textContent.startsWith('ERROR'),null,{timeout:240000});
  const harnessStatus=await page.locator('#schoolStatus').textContent();assert.ok(!harnessStatus.startsWith('ERROR'),harnessStatus);
  const report=await page.evaluate(()=>window.__liveSmokeReport);await fs.mkdir(root+'/evidence',{recursive:true});await fs.writeFile(root+'/evidence/'+fixture+'.json',JSON.stringify(report,null,2));
  assert.deepEqual(errors,[]);results.push({fixture,liveHost:true,remoteModel:fixture==='heavy'||Boolean(process.env.UI_LIVE_5TOWERS),localFixtureIntercept:fixture==='5towers'&&!process.env.UI_LIVE_5TOWERS,normalViewer:true,penGuideUndoClearOffset:true,errors});
  console.log(fixture+' live-host smoke evidence saved');await page.close();
 }
 const validator=(await fs.readFile('scripts/validate-zoom-rollout.mjs','utf8')).replace('.wrangler/zoom-rollout/evidence',root+'/evidence').replace("['5towers','heavy','school','5towers-rollback']","['5towers','heavy']");
 await fs.writeFile(root+'/validate.mjs',validator);await import('../.wrangler/ui-v1-rollout/validate.mjs');
 await fs.writeFile(root+'/live-smoke.json',JSON.stringify({result:'PASS',results},null,2));
}finally{await browser.close();}
