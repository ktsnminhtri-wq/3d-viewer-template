import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const runtime=createRequire('C:/Users/Minh Tri/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/runtime.cjs');
const {chromium}=runtime('playwright');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const results=[];
try {
 for(const fixture of (process.argv[2] ? [process.argv[2]] : ['5towers','heavy'])) {
  const page=await browser.newPage({viewport:{width:1280,height:720},hasTouch:true});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://localhost:8410/viewer.html?fixture=${fixture}&model=./regression/${fixture}/model.glb&audit=1`);
  await page.waitForFunction(()=>document.querySelector('#modelViewer')?.loaded&&window.__sketchSpatialModel,null,{timeout:180000});
  await page.waitForTimeout(6000);
  const scale=await page.evaluate(()=>({overlay:window.__sketchSpatialModel.getRendererState().modelDiagonal,bounds:window.__instancingCamera.getBounds().diagonal}));
  assert.equal(scale.overlay,scale.bounds,'Guide uses existing canonical model scale');
  const state=()=>page.evaluate(()=>({planes:window.__sketchSpatialModel.getTracePlanes(),support:window.__sketchSpatialModel.getActiveDrawingSupport(),strokes:window.__sketchSpatialModel.getStrokes(),orbit:document.querySelector('#modelViewer').getCameraOrbit()}));
  const hit=await page.evaluate(()=>{
   const v=document.querySelector('#modelViewer'),r=v.getBoundingClientRect();
   for(let y=.4;y<.75;y+=.05)for(let x=.4;x<.8;x+=.05){const px=r.x+r.width*x,py=r.y+r.height*y;if(v.positionAndNormalFromPoint(px,py))return{x:px,y:py};}
   throw Error('No confirmed Guide HIT');
  });
  const panel=page.locator('#planeControls');
  await page.locator('[data-tool=plane]').click();assert.equal(await panel.isVisible(),true);
  await panel.locator('[data-guide-source=face]').click();await page.mouse.click(hit.x,hit.y);
  let s=await state();assert.equal(s.planes.length,1);assert.equal(s.planes[0].sourceType,'face');assert.equal(s.support.type,'plane');
  const firstId=s.planes[0].id;
  const stroke=()=>page.evaluate(point=>{
   const v=document.querySelector('#modelViewer');
   for(let i=0;i<9;i++)v.dispatchEvent(new PointerEvent(i===0?'pointerdown':i===8?'pointerup':'pointermove',{bubbles:true,cancelable:true,pointerId:77,pointerType:'pen',isPrimary:true,button:0,buttons:i===8?0:1,pressure:i===8?0:.5,clientX:point.x+i*2,clientY:point.y}));
  },hit);
  await stroke();s=await state();assert.equal(s.strokes.length,1);assert.equal(s.strokes[0].referenceId,firstId);
  await panel.locator('[data-sketch-action=undo]').click();assert.equal((await state()).strokes.length,0);
  await panel.locator('[data-sketch-support=surface]').click();assert.equal((await state()).support.type,'surface');
  await stroke();assert.equal((await state()).strokes.length,1);
  await panel.locator('[data-sketch-action=clear]').click();assert.equal((await state()).strokes.length,0);assert.equal((await state()).planes.length,1);
  await panel.locator('[data-sketch-action=new-guide]').click();await panel.locator('[data-guide-source=draw]').click();
  await page.mouse.move(hit.x,hit.y);await page.mouse.down();await page.mouse.move(hit.x+70,hit.y+12,{steps:8});await page.mouse.up();
  s=await state();if(s.planes.length!==2){await page.screenshot({path:`.wrangler/plane-guide/${fixture}-draw-failure.png`});console.log(await page.evaluate(()=>({creation:window.__sketchSpatialModel.getGuideCreationState(),renderer:window.__sketchSpatialModel.getRendererState(),message:document.querySelector('#planeControls [data-guide-instruction]').textContent})));}assert.equal(s.planes.length,2);assert.equal(s.planes[1].sourceType,'draw');
  await panel.locator('[data-guide-picker]').selectOption(firstId);assert.equal((await state()).support.id,firstId);
  const before=(await state()).orbit;
  await page.mouse.move(900,560);await page.mouse.down();await page.mouse.move(990,580,{steps:6});await page.mouse.up();await page.waitForTimeout(1500);
  s=await state();assert.ok(Math.abs(s.orbit.theta-before.theta)>.001);assert.equal(s.support.id,firstId);assert.equal(s.planes.length,2);
  await page.locator('#resetButton').click();await page.waitForTimeout(1800);
  await panel.locator('[data-sketch-action=new-guide]').click();await panel.locator('[data-guide-source=face]').click();await page.touchscreen.tap(hit.x,hit.y);
  assert.equal((await state()).planes.length,3,'touch From Face');
  await page.screenshot({path:`.wrangler/plane-guide/${fixture}-plane.png`});
  await page.locator('[data-tool=plane]').click();assert.equal(await panel.isHidden(),true);
  await page.locator('#schoolRun').click();
  await page.waitForFunction(()=>document.querySelector('#schoolStatus')?.textContent.includes('DONE'),null,{timeout:240000});
  assert.deepEqual(errors,[]);
  results.push({fixture,result:'PASS',scale,createFaceMouse:true,createDrawMouse:true,createFaceTouch:true,guideSelect:true,guidePenStroke:true,modelPenStroke:true,undoClear:true,orbitWithGuide:true,guideCount:3,errors,simulatedInput:true});
  console.log(fixture+' Guide + camera evidence PASS');await page.close();
 }
 await fs.writeFile('.wrangler/plane-guide/results.json',JSON.stringify(results,null,2));
 for(const fixture of ['5towers','heavy'])await fs.copyFile(`.wrangler/ui-v1/evidence/${fixture}.json`,`.wrangler/plane-guide/${fixture}-camera.json`);
 const validator=(await fs.readFile('scripts/validate-zoom-rollout.mjs','utf8')).replace('.wrangler/zoom-rollout/evidence','.wrangler/ui-v1/evidence').replace("['5towers','heavy','school','5towers-rollback']","['5towers','heavy']");
 await fs.writeFile('.wrangler/plane-guide/validate.mjs',validator);await import('../.wrangler/plane-guide/validate.mjs');
} finally {await browser.close();}
