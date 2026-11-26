import fs from 'node:fs/promises';
import {createRequire} from 'node:module';
const requireRuntime=createRequire('C:/Users/Minh Tri/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/runtime.cjs');
const {chromium}=requireRuntime('playwright');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try {
 for(const fixture of ['5towers','heavy']) {
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  await page.goto(`http://localhost:8410/viewer.html?fixture=${fixture}&model=./regression/${fixture}/model.glb&audit=1`);
  await page.waitForFunction(()=>document.querySelector('#modelViewer')?.loaded,null,{timeout:180000});
  await page.locator('#schoolRun').click();
  await page.waitForFunction(()=>document.querySelector('#schoolStatus')?.textContent.includes('DONE'),null,{timeout:240000});
  await page.screenshot({path:`.wrangler/ui-v1/${fixture}-camera-after.png`});
  console.log(fixture+' camera evidence saved');
  await page.close();
 }
 const validator=(await fs.readFile('scripts/validate-zoom-rollout.mjs','utf8')).replace('.wrangler/zoom-rollout/evidence','.wrangler/ui-v1/evidence').replace("['5towers','heavy','school','5towers-rollback']","['5towers','heavy']");
 await fs.writeFile('.wrangler/ui-v1/validate.mjs',validator);
 await import('../.wrangler/ui-v1/validate.mjs');
} finally {await browser.close();}
