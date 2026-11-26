import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const runtime=createRequire('C:/Users/Minh Tri/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/runtime.cjs');
const {chromium}=runtime('playwright');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try {
 const page=await browser.newPage({viewport:{width:1280,height:720}});
 await page.goto('http://localhost:8410/viewer.html?fixture=5towers&model=./regression/5towers/model.glb&penDebug=1');
 await page.waitForFunction(()=>document.querySelector('#modelViewer')?.loaded&&window.__sketchSpatialModel,null,{timeout:180000});
 await page.locator('[data-tool=plane]').click();await page.locator('#planeControls [data-guide-source=draw]').click();
 const result=await page.evaluate(()=>{
  const v=document.querySelector('#modelViewer'),api=window.__sketchSpatialModel;let p;
  for(let y=300;y<500&&!p;y+=30)for(let x=500;x<950;x+=30)if(v.positionAndNormalFromPoint(x,y)){p={x,y};break;}
  if(!p)throw Error('No confirmed HIT');
  const send=(type,pointerType,id,x,y)=>v.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:id,pointerType,button:0,isPrimary:true,buttons:type==='pointerup'?0:1,pressure:.5,clientX:x,clientY:y}));
  send('pointerdown','touch',55,p.x,p.y);for(let i=1;i<9;i++)send('pointermove','touch',55,p.x+i*8,p.y+10);send('pointerup','touch',55,p.x+72,p.y+10);
  const before=api.getTracePlanes()[0];
  const slider=document.querySelector('#planeControls [data-guide-offset] input');slider.value=Number(slider.max)*.1;slider.dispatchEvent(new Event('input'));
  const after=api.getTracePlanes()[0];
  send('pointerdown','pen',77,p.x,p.y);for(let i=1;i<8;i++)send('pointermove','pen',77,p.x+i*3,p.y);send('pointerup','pen',77,p.x+24,p.y);
  const strokeCount=api.getStrokes().length;
  document.querySelector('.sketch-debug [data-sketch-action=undo]').click();const undone=api.getStrokes().length;
  send('pointerdown','pen',78,p.x,p.y);for(let i=1;i<8;i++)send('pointermove','pen',78,p.x+i*3,p.y);send('pointerup','pen',78,p.x+24,p.y);
  document.querySelector('.sketch-debug [data-sketch-action=clear]').click();
  return {before,after,strokeCount,undone,cleared:api.getStrokes().length,planeCount:api.getTracePlanes().length,debugOffset:document.querySelector('.sketch-debug [data-guide-offset] input').value,offset:slider.value};
 });
 assert.equal(result.before.sourceType,'draw');assert.equal(result.planeCount,1);assert.notDeepEqual(result.before.origin,result.after.origin);assert.equal(result.strokeCount,1);assert.equal(result.undone,0);assert.equal(result.cleared,0);assert.equal(result.debugOffset,result.offset);
 await page.locator('#planeControls [data-sketch-action=new-guide]').click();await page.locator('#planeControls [data-guide-source=face]').click();await page.locator('[data-tool=plane]').click();
 assert.equal(await page.evaluate(()=>window.__sketchSpatialModel.getGuideCreationState().pending),false);
 await fs.writeFile('.wrangler/plane-guide/input-results.json',JSON.stringify({result:'PASS',syntheticTouchDraw:true,debugUndoClear:true,offset:true,closeCancelsCreation:true,...result},null,2));console.log('Touch Draw / offset / debug Undo-Clear / cancel PASS');
}finally{await browser.close();}
