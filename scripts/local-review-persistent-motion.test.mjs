import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const require=createRequire('C:/Users/Minh Tri/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/runtime.cjs');
const {chromium}=require('playwright');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--use-gl=angle','--use-angle=swiftshader']});
const page=await browser.newPage({viewport:{width:1280,height:720}}), errors=[], missing=[];
page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400 && new URL(r.url()).hostname==='localhost') missing.push(`${r.status()} ${r.url()}`);});
try{
 await page.goto(process.env.REVIEW_TEST_URL || 'http://localhost:8000/?localReview=1',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.querySelector('#modelViewer')?.loaded && document.querySelector('[data-tool=comment]'),null,{timeout:180000});
 await page.waitForTimeout(5000);
 assert.equal(await page.locator('#lightingStudio').isHidden(),true);
 assert.equal(await page.locator('[data-tool=comment]').isVisible(),true);
 await page.locator('[data-tool=comment]').click();
 assert.equal(await page.locator('.review-panel').isVisible(),true);
 assert.match(await page.locator('.review-demo-label').innerText(),/LOCAL DEVELOPMENT MODE/);
 await page.screenshot({path:'reports/local-persistent-panel.png'});
 const hit=await page.evaluate(()=>{const v=document.querySelector('#modelViewer'),r=v.getBoundingClientRect();for(let y=.28;y<.8;y+=.035)for(let x=.2;x<.75;x+=.035){const px=r.left+r.width*x,py=r.top+r.height*y;const h=v.positionAndNormalFromPoint(px,py);if(h?.position)return{x:px,y:py,p:{x:h.position.x,y:h.position.y,z:h.position.z}};}return null;});
 assert.ok(hit,'No pickable model surface found');
 await page.evaluate(()=>{const v=document.querySelector('#modelViewer'),f=v.positionAndNormalFromPoint.bind(v);v.positionAndNormalFromPoint=(x,y)=>{const h=f(x,y);if(h?.position)window.__reviewTestPick={x:h.position.x,y:h.position.y,z:h.position.z};return h;};});await page.mouse.click(hit.x,hit.y);hit.p=await page.evaluate(()=>window.__reviewTestPick);await page.locator('.review-card textarea').fill('Local visual review note');await page.locator('.review-card input[type=checkbox]').check();
 await page.screenshot({path:'reports/local-persistent-arrow.png'});
 await page.locator('.review-card button:has-text("Save")').click();await page.waitForSelector('.review-marker'); hit.p=await page.evaluate(()=>window.__localReviewAnchors()[0].position);
 const check=async()=>page.evaluate(async p=>{const {projectAnchor}=await import('./zoom-interaction.js');const v=document.querySelector('#modelViewer'),m=document.querySelector('.review-marker'),r=m.getBoundingClientRect(),q=projectAnchor(v,p);return {drift:Math.hypot(r.left+r.width/2-q.x,r.top+r.height/2-q.y),x:q.x,y:q.y};},hit.p);
 const before=await check();assert.ok(before.drift<2,JSON.stringify(before));
 await page.mouse.move(900,400);await page.mouse.down();await page.mouse.move(960,430,{steps:8});await page.mouse.up();await page.waitForTimeout(5000);const orbit=await check();assert.ok(orbit.drift<2,JSON.stringify(orbit));
 await page.mouse.move(750,400);await page.mouse.wheel(0,-100);await page.waitForTimeout(5000);const zoom=await check();if(zoom.drift>=2) console.log('DIAGNOSTIC',JSON.stringify(await page.evaluate(()=>{const m=document.querySelector('.review-marker'),r=m.getBoundingClientRect(),v=document.querySelector('#modelViewer');return {marker:{x:r.x+r.width/2,y:r.y+r.height/2,style:m.getAttribute('style')},saved:window.__localReviewAnchors(),orbit:v.getCameraOrbit(),target:v.getCameraTarget()};})));assert.ok(zoom.drift<2,JSON.stringify(zoom));
 await page.setViewportSize({width:1100,height:700}); await page.waitForTimeout(3000); const resize=await check(); assert.ok(resize.drift<2,JSON.stringify({resize}));
 await page.locator('#resetButton').click(); await page.waitForTimeout(5000); const reset=await check(); assert.ok(reset.drift<2,JSON.stringify({reset})); console.log('RESIZE_RESET',JSON.stringify({resize,reset}));
 await page.locator('.review-marker').click();assert.equal(await page.locator('.review-card').isVisible(),true);await page.keyboard.press('Escape');assert.equal(await page.locator('.review-card').isHidden(),true);
 await page.locator('[data-tool=measure]').click();assert.equal(await page.locator('[data-tool=comment]').getAttribute('aria-pressed'),'false');
 await page.locator('.review-panel [data-action=close]').click();assert.equal(await page.locator('.review-panel').isHidden(),true);
 await page.locator('.lighting-studio-toggle').click();assert.equal(await page.locator('#lightingStudio').isVisible(),true);await page.locator('[data-tool=comment]').click();assert.equal(await page.locator('#lightingStudio').isHidden(),true);
 assert.deepEqual(errors,[]);assert.deepEqual(missing,[]);
 console.log(JSON.stringify({result:'PASS',hit,markerDriftPx:{before:before.drift,orbit:orbit.drift,zoom:zoom.drift},errors,missing},null,2));
}finally{await browser.close();}







