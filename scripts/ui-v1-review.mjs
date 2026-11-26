import fs from 'node:fs/promises';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const requireRuntime=createRequire('C:/Users/Minh Tri/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/runtime.cjs');
const {chromium}=requireRuntime('playwright');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const dir='.wrangler/ui-v1',rows=[];
const layouts=[['desktop',1280,720,false],['tablet-landscape',1180,820,true],['tablet-portrait',820,1180,true],['phone',390,844,true],['phone-small',320,568,true]];
try{
for(const [name,width,height,touch] of layouts){
 const context=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:1});
 const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 for(const before of [true,false]){
  await page.goto(`http://localhost:8410/viewer.html?fixture=5towers&model=./regression/5towers/model.glb${before?'&ui=before':''}`);
  await page.waitForFunction(()=>document.querySelector('#modelViewer')?.loaded&&document.querySelector('.viewer-tool-rail'),null,{timeout:120000});
  await page.mouse.move(width-10,10);await page.waitForTimeout(1200);
  await page.screenshot({path:`${dir}/${name}-${before?'before':'after'}.png`});
  if(before)continue;
  const data=await page.evaluate(()=>{
   const rect=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom};};
   return {viewport:{w:innerWidth,h:innerHeight},scroll:document.documentElement.scrollWidth,debug:document.querySelectorAll('.sketch-debug,[data-sketch-debug]').length,groups:[...document.querySelectorAll('.camera-group')].map(e=>e.getAttribute('aria-label')),rail:rect(document.querySelector('.viewer-tool-rail')),bar:rect(document.querySelector('.controls')),buttons:[...document.querySelectorAll('.controls button,.viewer-tool-rail button')].filter(e=>e.getClientRects().length).map(e=>({id:e.id||e.getAttribute('aria-label'),...rect(e)})),tooltip:getComputedStyle(document.querySelector('.viewer-tool-rail span')).visibility,appearance:{environment:document.querySelector('#modelViewer').getAttribute('environment-image'),tone:document.querySelector('#modelViewer').getAttribute('tone-mapping')}};
  });
  assert.equal(data.debug,0);assert.deepEqual(data.groups,['View Mode','Lens','Actions']);assert.ok(data.scroll<=width);assert.equal(data.tooltip,'hidden');
  assert.ok(data.bar.x>=0&&data.bar.right<=width&&data.bar.bottom<=height,name+' toolbar fits');assert.ok(data.rail.right<data.bar.x||data.rail.bottom<data.bar.y||data.rail.y>data.bar.bottom,name+' rail/bar overlap');
  for(const b of data.buttons)assert.ok(b.w>=43.9&&b.h>=43.9,name+'/'+b.id+'44px');
  await page.locator('#fovButton').click();await page.waitForTimeout(150);const fov=await page.locator('#fovPanel').boundingBox();assert.ok(fov.x>=0&&fov.x+fov.width<=width&&fov.y>=0,'FOV fits '+name);
  await page.keyboard.press('Escape');assert.ok(await page.locator('.hint').isHidden());
  const pen=page.locator('[data-tool=pen]');if(touch){await pen.tap();assert.equal(await pen.getAttribute('aria-pressed'),'false');assert.equal(await page.locator('.viewer-tool-rail span').first().evaluate(e=>getComputedStyle(e).visibility),'hidden');await pen.tap();}
  else{await pen.hover();assert.equal(await page.locator('.viewer-tool-rail span').first().evaluate(e=>getComputedStyle(e).visibility),'visible');await page.mouse.move(width-10,10);}
  assert.equal(await page.locator('button[aria-label^="Plane"]').isEnabled(),false);assert.equal(await page.locator('button[aria-label^="Section"]').isEnabled(),false);
  rows.push({name,result:'PASS',simulated:true,physicalDevice:false,...data,fov,errors});console.log(name+' layout PASS');
 }
 await context.close();
}
await fs.writeFile(dir+'/layout.json',JSON.stringify(rows,null,2));
}finally{await browser.close();}
