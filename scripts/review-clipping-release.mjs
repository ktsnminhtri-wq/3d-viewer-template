import {readFile,readdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';import {spawnSync} from 'node:child_process';import assert from 'node:assert/strict';
const sha=b=>createHash('sha256').update(b).digest('hex'),dir='dist/camera-clipping-release',base='.wrangler/clipping-release/baseline';
const m=JSON.parse(await readFile(dir+'/manifest.json'));
assert.deepEqual((await readdir(dir+'/payload')).sort(),['app.js','camera-framing.js','instancing-camera.js']);
const checks=[];
for(const f of m.files){const b=await readFile(dir+'/payload/'+f.path);assert.equal(sha(b),f.sha256);assert.equal(spawnSync(process.execPath,['--check',dir+'/payload/'+f.path]).status,0);checks.push({file:f.path,sha256:f.sha256,syntax:'PASS'});}
for(const name of ['camera-framing.js','instancing-camera.js'])assert.equal(sha(await readFile(dir+'/payload/'+name)),sha(await readFile(name)),name+' exactly proven local source');
const app=await readFile(dir+'/payload/app.js','utf8');assert.ok(!/zoom-prototype|zoom-wheel|zoom-debug|zoom-performance|camera-debug|cloud-auth|Clerk/.test(app));assert.ok(app.includes('modelViewer.addEventListener("wheel", () => {'));
const diffs={};for(const name of ['app.js','instancing-camera.js']){const d=spawnSync('git',['diff','--no-index','--',base+'/'+name,dir+'/payload/'+name],{encoding:'utf8'});assert.equal(d.status,1);await writeFile('.wrangler/clipping-release/'+name+'.diff',d.stdout);diffs[name]=d.stdout;}
assert.equal((diffs['app.js'].match(/^@@ /gm)||[]).length,5,'only five camera hunks');
for(const f of m.baseline){const r=await fetch('https://app.tri-labs.com/'+f.path,{signal:AbortSignal.timeout(15000)});assert.equal(r.status,200);assert.equal(sha(Buffer.from(await r.arrayBuffer())),f.sha256,'production drift '+f.path);}
const zoom=JSON.parse(await readFile('.wrangler/clipping-release/zoom-before.json'));for(const [file,hash] of Object.entries(zoom))assert.equal(sha(await readFile(file)),hash,'zoom untouched '+file);
const report={payload:checks,appHunks:5,exactProvenBridge:true,productionBaseline:'no drift',zoomRelease:'all files hash-identical',standaloneSiteDeploy:false};await writeFile('.wrangler/clipping-release/review.json',JSON.stringify(report,null,2));console.log(report);
