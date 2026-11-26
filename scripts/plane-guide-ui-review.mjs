import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const runtime=createRequire('C:/Users/Minh Tri/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/runtime.cjs');
const {chromium}=runtime('playwright');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const results=[];
try {
 for(const [name,width,height,touch] of [['desktop',1280,720,false],['tablet-landscape',1180,820,true],['tablet-portrait',820,1180,true],['phone',390,844,true],['phone-small',320,568,true]]) {
  const context=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch});
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://localhost:8410/viewer.html?fixture=5towers&model=./regression/5towers/model.glb');
  await page.waitForFunction(()=>document.querySelector('#modelViewer')?.loaded&&window.__sketchSpatialModel,null,{timeout:180000});
  assert.equal(await page.locator('.sketch-debug').count(),0);
  const plane=page.locator('[data-tool=plane]'),panel=page.locator('#planeControls');
  assert.equal(await panel.isHidden(),true);if(touch)await plane.tap();else await plane.click();
  const rect=await panel.boundingBox();assert.ok(rect.x>=0&&rect.y>=0&&rect.x+rect.width<=width&&rect.y+rect.height<=height);
  const buttons=await panel.locator('button,select,input').evaluateAll(es=>es.filter(e=>e.getClientRects().length).map(e=>({name:e.textContent||e.getAttribute('aria-label'),w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height})));
  for(const b of buttons)assert.ok(b.w>=44&&b.h>=44,name+'/'+b.name+' touch size');
  await page.mouse.move(width-3,height-3);await page.screenshot({path:`.wrangler/plane-guide/${name}.png`});
  if(touch)await plane.tap();else await plane.click();assert.equal(await panel.isHidden(),true);
  assert.equal(await page.locator('button[aria-label^=Section]').isEnabled(),false);
  assert.deepEqual(errors,[]);results.push({name,rect,buttons,result:'PASS',simulated:true});await context.close();console.log(name+' Plane UI PASS');
 }
 const page=await browser.newPage({viewport:{width:1280,height:720}});
 await page.goto('http://localhost:8410/viewer.html?fixture=5towers&model=./regression/5towers/model.glb&penDebug=1');
 await page.waitForFunction(()=>document.querySelector('#modelViewer')?.loaded&&window.__sketchSpatialModel,null,{timeout:180000});
 assert.equal(await page.locator('.sketch-debug').count(),1);
 await page.locator('.sketch-debug [data-sketch-action=new-guide]').click();
 assert.equal(await page.locator('.sketch-debug [data-guide-menu]').isVisible(),true);
 await page.locator('.sketch-debug [data-guide-source=face]').click();
 assert.equal(await page.evaluate(()=>window.__sketchSpatialModel.getGuideCreationState().pending),true);
 const point=await page.evaluate(()=>{const v=document.querySelector('#modelViewer');for(let y=300;y<500;y+=30)for(let x=500;x<950;x+=30)if(v.positionAndNormalFromPoint(x,y))return{x,y};throw Error('No HIT');});
 await page.mouse.click(point.x,point.y);
 assert.equal(await page.evaluate(()=>window.__sketchSpatialModel.getTracePlanes().length),1);
 assert.equal(await page.locator('.sketch-debug [data-sketch-support=plane]').getAttribute('aria-pressed'),'true');
 await page.locator('.sketch-debug [data-sketch-support=surface]').click();assert.equal(await page.locator('#planeControls [data-sketch-support=surface]').getAttribute('aria-pressed'),'true');
 await page.locator('[data-tool=plane]').click();await page.keyboard.press('Escape');
 // Escape dispatched to a panel descendant is the explicit close affordance.
 await page.locator('#planeControls [data-sketch-support=surface]').focus();await page.keyboard.press('Escape');assert.equal(await page.locator('#planeControls').isHidden(),true);
 results.push({debugDelegation:'PASS',sameReferenceStore:true});
 await fs.writeFile('.wrangler/plane-guide/ui-results.json',JSON.stringify(results,null,2));
}finally{await browser.close();}
