import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const require=createRequire('C:/Users/Minh Tri/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/runtime.cjs');
const browser=await require('playwright').chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try {
 const page=await browser.newPage({viewport:{width:1280,height:720}}), errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://localhost:8410/viewer.html?fixture=5towers&model=./regression/5towers/model.glb');
 await page.waitForFunction(()=>document.querySelector('#modelViewer')?.loaded&&window.__sketchSpatialModel,null,{timeout:180000});
 await page.locator('#isoButton').click(); await page.waitForTimeout(3000);
 const hit=await page.evaluate(()=>{const v=document.querySelector('#modelViewer'),r=v.getBoundingClientRect();for(let y=.25;y<.8;y+=.02)for(let x=.3;x<.75;x+=.02){const p={x:r.x+r.width*x,y:r.y+r.height*y};const h=v.positionAndNormalFromPoint(p.x,p.y);if(h&&h.normal.y/Math.hypot(h.normal.x,h.normal.y,h.normal.z)>.866)return {...p,height:h.position.y};}throw Error('no floor hit');});
 const panel=page.locator('#planeControls');await page.locator('[data-tool=plane]').click();await panel.locator('[data-guide-source=draw]').click();
 await page.mouse.move(hit.x,hit.y);await page.mouse.down();await page.mouse.move(hit.x+70,hit.y+12,{steps:8});await page.mouse.up();
 const result=await page.evaluate(()=>{const a=window.__sketchSpatialModel,p=a.getTracePlanes().at(-1);return {plane:p,anchor:a.getGuideAnchorV(p.id),diagonal:a.getRendererState().modelDiagonal};});
 assert.equal(result.anchor,0);assert.ok(Math.abs(result.plane.origin.y-result.plane.height/2-hit.height)<1e-4*result.diagonal);
 assert.equal(await panel.getAttribute('data-guide-state'),'edge-on');
 await page.evaluate(()=>{const v=document.querySelector('#modelViewer'),o=v.getCameraOrbit();v.cameraOrbit=`${o.theta+Math.PI/3}rad ${o.phi}rad ${o.radius}m`;v.jumpCameraToGoal();});
 await page.waitForFunction(()=>document.querySelector('#planeControls').dataset.guideState==='ready',null,{timeout:10000});
 assert.equal(await panel.locator('[data-guide-instruction]').isHidden(),true);assert.deepEqual(errors,[]);
 console.log('5towers floor bottom, anchor and camera-only edge-on recovery PASS');
} finally {await browser.close();}
