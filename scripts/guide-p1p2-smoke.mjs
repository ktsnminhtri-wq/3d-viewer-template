import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const require=createRequire('C:/Users/Minh Tri/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/runtime.cjs');
const browser=await require('playwright').chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try { for(const fixture of ['5towers']) {
 const page=await browser.newPage({viewport:{width:1280,height:720}}), errors=[]; page.on('pageerror',e=>errors.push(e.message));
 await page.goto(`http://localhost:8410/viewer.html?fixture=${fixture}&model=./regression/${fixture}/model.glb`);
 await page.waitForFunction(()=>document.querySelector('#modelViewer')?.loaded&&window.__sketchSpatialModel,null,{timeout:180000});
 const hit=await page.evaluate(()=>{let v=document.querySelector('#modelViewer'),r=v.getBoundingClientRect();for(let y=.35;y<.75;y+=.05)for(let x=.35;x<.8;x+=.05){let p={x:r.x+r.width*x,y:r.y+r.height*y};if(v.positionAndNormalFromPoint(p.x,p.y))return p;} throw Error('no hit')});
 const panel=page.locator('#planeControls');await page.locator('[data-tool=plane]').click();
 for(const source of ['horizontal','wall-x','wall-z','face','screen','draw']) {
  if(source!=='horizontal')await panel.locator('[data-sketch-action=new-guide]').click();
  await panel.locator(`[data-guide-source="${source}"]`).click();
  const pos=await page.evaluate(p=>document.querySelector('#modelViewer').positionAndNormalFromPoint(p.x,p.y).position,hit);
  if(['screen','draw'].includes(source)){await page.mouse.move(hit.x,hit.y);await page.mouse.down();await page.mouse.move(hit.x+70,hit.y+12,{steps:8});await page.mouse.up();}else await page.mouse.click(hit.x,hit.y);
  const plane=await page.evaluate(()=>window.__sketchSpatialModel.getTracePlanes().at(-1));
  assert.equal(plane.sourceType,source==='screen'?'draw':source==='draw'?'extrude':source);
  console.log(source, await panel.locator('[data-guide-picker] option:checked').textContent());
  assert.ok((await panel.locator('[data-guide-picker] option:checked').textContent()).endsWith(({horizontal:'Horizontal','wall-x':'Wall X','wall-z':'Wall Z',face:'Face',screen:'Screen',draw:'Draw'})[source]));
  if(['horizontal','wall-x','wall-z'].includes(source)) assert.ok(Math.hypot(plane.origin.x-pos.x,plane.origin.y-pos.y,plane.origin.z-pos.z)<1e-6);
 }
 assert.equal(await panel.getAttribute('data-guide-state'),'edge-on');
 await page.evaluate(p=>{const v=document.querySelector('#modelViewer');for(let i=0;i<3;i++)v.dispatchEvent(new PointerEvent(i===0?'pointerdown':i===2?'pointerup':'pointermove',{bubbles:true,cancelable:true,pointerId:77,pointerType:'pen',button:0,clientX:p.x+i*2,clientY:p.y,pressure:.5}));},hit);
 assert.equal(await page.evaluate(()=>window.__sketchSpatialModel.getStrokes().length),0);
 assert.equal(await panel.locator('[data-guide-instruction]').textContent(), 'Xoay camera \u0111\u1ec3 v\u1ebd l\u00ean Guide');
 await page.evaluate(()=>{const v=document.querySelector('#modelViewer'),o=v.getCameraOrbit();v.cameraOrbit=`${o.theta+Math.PI/3}rad ${o.phi}rad ${o.radius}m`;v.jumpCameraToGoal();});
 await page.waitForTimeout(1500);
 await page.evaluate(p=>{const v=document.querySelector('#modelViewer');for(let i=0;i<8;i++)v.dispatchEvent(new PointerEvent(i===0?'pointerdown':i===7?'pointerup':'pointermove',{bubbles:true,cancelable:true,pointerId:78,pointerType:'pen',button:0,clientX:p.x+i*3,clientY:p.y,pressure:.5}));},hit);
 assert.equal(await page.evaluate(()=>window.__sketchSpatialModel.getStrokes().length),1);
 assert.equal(await panel.getAttribute('data-guide-state'),'ready');
 assert.equal(await panel.locator('[data-guide-instruction]').isHidden(),true);
 assert.deepEqual(errors,[]); console.log(fixture,'sources and edge-on PASS'); await page.close();
 }} finally {await browser.close();}
