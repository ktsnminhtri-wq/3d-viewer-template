import {readFile,readdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
const dir='dist/desktop-zoom-release',sha=b=>createHash('sha256').update(b).digest('hex');
const manifest=JSON.parse(await readFile(dir+'/manifest.json'));
assert.deepEqual((await readdir(dir+'/payload')).sort(),['app.js','zoom-interaction.js','zoom-wheel.js']);
const checks=[];
for(const item of manifest.files){const bytes=await readFile(dir+'/payload/'+item.path);assert.equal(sha(bytes),item.sha256);assert.equal(bytes.length,item.bytes);assert.equal(spawnSync(process.execPath,['--check',dir+'/payload/'+item.path]).status,0);checks.push({file:item.path,hash:'PASS',syntax:'PASS'});}
const live=await readFile('.wrangler/zoom-release/baseline/app.js','utf8');
const app=await readFile(dir+'/payload/app.js','utf8');
const old='modelViewer.addEventListener("wheel", () => {\n  userNavigationStarted = true;\n}, { passive: true });';
const replacement='window.addEventListener("wheel", (event) => {\n  if (event.composedPath().includes(modelViewer)) userNavigationStarted = true;\n}, { capture: true, passive: true });';
const addition='\n// Desktop anchored dolly; native touch/pinch and explicit rollback remain available.\nif (new URLSearchParams(location.search).get("legacyZoom") !== "1") {\n  void import("./zoom-wheel.js");\n}\n';
assert.equal(app,live.replace(old,replacement)+addition,'only two reviewed app changes');
const wheel=await readFile(dir+'/payload/zoom-wheel.js','utf8');
assert.ok(!/__zoomPerf|prototype-step|zoomDebug|requestAnimationFrame|fieldOfView\s*=|\.geometry/.test(wheel));
assert.ok(wheel.includes('if(event.ctrlKey){invalidate();return;}'));
const interaction=await readFile(dir+'/payload/zoom-interaction.js','utf8');
assert.ok(interaction.startsWith(await readFile('zoom-interaction.js','utf8')),'tested dolly math unchanged');
const baseline=[];
for(const item of manifest.preservedBaseline){const response=await fetch('https://app.tri-labs.com/'+item.path,{signal:AbortSignal.timeout(15000)});assert.equal(response.status,200);assert.equal(sha(Buffer.from(await response.arrayBuffer())),item.sha256,'live drift '+item.path);baseline.push({file:item.path,status:200,sha256:item.sha256});}
const diff=spawnSync('git',['diff','--no-index','--','.wrangler/zoom-release/baseline/app.js',dir+'/payload/app.js'],{encoding:'utf8'});assert.equal(diff.status,1);await writeFile('.wrangler/zoom-release/app-review.diff',diff.stdout);
const report={checks,appDiff:'exactly two reviewed changes',diagnostics:'absent from wheel runtime',liveBaseline:baseline,standaloneSiteDeploy:false};await writeFile('.wrangler/zoom-release/review.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
