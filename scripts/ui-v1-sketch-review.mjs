import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const runtime=createRequire('C:/Users/Minh Tri/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/runtime.cjs');
const {chromium}=runtime('playwright');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try {
 const page=await browser.newPage({viewport:{width:1280,height:720}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const results=[];
 for(const debug of [false,true]) {
  await page.goto('http://localhost:8410/viewer.html?fixture=5towers&model=./regression/5towers/model.glb'+(debug?'&penDebug=1':''));
  await page.waitForFunction(()=>document.querySelector('#modelViewer')?.loaded&&window.__sketchSpatialModel,null,{timeout:180000});
  await page.waitForTimeout(1500);
  const draw=()=>page.evaluate(()=>{
   const mv=document.querySelector('#modelViewer'),r=mv.getBoundingClientRect();let point;
   for(let y=.4;y<.7&&!point;y+=.05)for(let x=.25;x<.75;x+=.05){const px=r.x+r.width*x,py=r.y+r.height*y;if(mv.positionAndNormalFromPoint(px,py)){point={x:px,y:py};break;}}
   if(!point)throw Error('No confirmed sketch HIT');
   for(let i=0;i<9;i++)mv.dispatchEvent(new PointerEvent(i===0?'pointerdown':i===8?'pointerup':'pointermove',{bubbles:true,cancelable:true,pointerId:77,pointerType:'pen',isPrimary:true,buttons:i===8?0:1,pressure:i===8?0:.5,clientX:point.x+i*2,clientY:point.y}));
   return {point,count:window.__sketchSpatialModel.getStrokes().length};
  });
  const start=await page.evaluate(()=>window.__sketchSpatialModel.getStrokes().length);
  const first=await draw();assert.equal(first.count,start+1,'enabled Pen creates stroke');
  await page.locator('[data-tool=pen]').click();const off=await draw();assert.equal(off.count,first.count,'disabled Pen ignores drawing');
  await page.locator('[data-tool=pen]').click();const on=await draw();assert.equal(on.count,first.count+1,'re-enabled Pen creates stroke');
  const panel=await page.locator('.sketch-debug').count();assert.equal(panel,debug?1:0);
  results.push({debug,syntheticPen:true,physicalStylus:false,start,first,off,on,panel});
 }
 assert.deepEqual(errors,[]);
 await fs.writeFile('.wrangler/ui-v1/sketch.json',JSON.stringify({result:'PASS',results,errors},null,2));console.log('Pen + debug gating PASS');
}finally{await browser.close();}
