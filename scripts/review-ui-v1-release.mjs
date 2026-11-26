import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
const out='dist/viewer-ui-v1-release',root='.wrangler/ui-v1-release';
const sha=b=>createHash('sha256').update(b).digest('hex');
const manifest=JSON.parse(await fs.readFile(out+'/manifest.json'));
let diff='';
for(const f of manifest.files){
 const b=await fs.readFile(root+'/extracted/'+f.path);
 assert.equal(sha(b),f.sha256);assert.equal(sha(await fs.readFile(f.path)),f.sha256,'Approved implementation changed');
 assert.equal(sha(await fs.readFile(root+'/candidate/'+f.path)),f.sha256);
 if(f.path.endsWith('.js')){const check=spawnSync(process.execPath,['--check',root+'/extracted/'+f.path],{encoding:'utf8'});assert.equal(check.status,0,check.stderr);}
 if(f.baselineSha256){const d=spawnSync('git',['diff','--no-index','--',root+'/baseline/'+f.path,root+'/extracted/'+f.path],{encoding:'utf8'});assert.ok(d.status===0||d.status===1);diff+=d.stdout+'\n';}
 else diff+='NEW FILE '+f.path+'\n'+b.toString()+'\n';
}
for(const f of manifest.preserved)assert.equal(sha(await fs.readFile(root+'/candidate/'+f.path)),f.sha256);
for(const name of ['sketch-spatial-model.js','viewer-quality.js','instancing-camera.js','camera-framing.js','app.js','zoom-wheel.js','zoom-interaction.js','lighting-config.json','viewer.html'])assert.ok(manifest.preserved.some(f=>f.path===name));
const dependencies=[];
for(const name of ['viewer-shell.js','sketch-controller.js','sketch-spatial-model.js','viewer-quality.js','app.js','instancing-camera.js','zoom-wheel.js','zoom-interaction.js']){
 const source=await fs.readFile(root+'/candidate/'+name,'utf8');
 const imports=[...source.matchAll(/(?:from\s*|import\s*\()\s*["']([^"']+)["']/g)].map(m=>m[1]);
 for(const specifier of imports)if(specifier.startsWith('./'))await fs.access(root+'/candidate/'+specifier.slice(2));
 dependencies.push({name,imports});
}
const helper=await fetch('https://app.tri-labs.com/viewer-shell.js?uiReleaseBaseline=20261011',{signal:AbortSignal.timeout(30000)});assert.equal(helper.status,404,'New helper unexpectedly exists in production');
const external=[];
for(const url of ['https://unpkg.com/@google/model-viewer@4.0.0/dist/model-viewer.min.js','https://unpkg.com/three@0.174.0/build/three.module.js','https://unpkg.com/three@0.174.0/build/three.core.js']){
 const response=await fetch(url,{signal:AbortSignal.timeout(45000)});assert.equal(response.status,200);external.push({url,status:response.status,sha256:sha(Buffer.from(await response.arrayBuffer()))});
}
manifest.zip={path:'viewer-ui-v1-payload.zip',sha256:sha(await fs.readFile(out+'/viewer-ui-v1-payload.zip'))};
manifest.rollback.zip={path:'viewer-ui-v1-rollback-payload.zip',sha256:sha(await fs.readFile(out+'/viewer-ui-v1-rollback-payload.zip'))};
manifest.dependencies={local:dependencies,external,loadOrder:'Parsed viewer DOM; module dependencies execute before sketch-controller. viewer-shell groups existing controls without changing IDs; sketch controller initializes existing renderer/store and rail. Camera adapter waits for model-viewer/load then emits canonical bounds; overlay handles that event and reads adapter bounds. Remote module completion order is asynchronous; no assumed order between app and adapter.'};
await fs.writeFile(out+'/manifest.json',JSON.stringify(manifest,null,2));
await fs.writeFile(root+'/review.diff',diff);
console.log(JSON.stringify({files:manifest.files,zip:manifest.zip,rollback:manifest.rollback.zip,preserved:manifest.preserved.length,dependencies:'PASS',syntax:'PASS',approvedBytes:'identical'},null,2));
