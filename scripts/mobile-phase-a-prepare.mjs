import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const root='.wrangler/mobile-phase-a';
const rollout='.wrangler/ui-v1-rollout';
const m=JSON.parse(await fs.readFile(rollout+'/preflight.json'));
const sha=b=>createHash('sha256').update(b).digest('hex');
const names=['viewer.html','app.js','styles.css','sketch.css','sketch-controller.js','sketch-spatial-model.js','viewer-quality.js','instancing-camera.js','camera-framing.js','zoom-wheel.js','zoom-interaction.js','lighting-config.json','assets/spruit-sunrise-1k-hdr.jpg'];
const records=[];
for(const variant of ['a','b']) for(const name of [...names,...(variant==='b'?['viewer-shell.js']:[])]) {
  const expected=(variant==='a'?m.baseline:[...m.preserved,...m.changed]).find(f=>f.path===name);
  assert.ok(expected,name);
  const bytes=await fs.readFile(`${rollout}/${variant==='a'?'baseline':'site'}/${name}`);
  assert.equal(sha(bytes),expected.sha256,variant+'/'+name);
  if(variant==='b') {const res=await fetch('https://app.tri-labs.com/'+name,{signal:AbortSignal.timeout(30000)});assert.equal(res.status,200);assert.equal(sha(Buffer.from(await res.arrayBuffer())),sha(bytes),'live '+name);}
  const dest=`${root}/site/${variant}/${name}`;await fs.mkdir(path.dirname(dest),{recursive:true});await fs.writeFile(dest,bytes);
  records.push({route:`/${variant}/${name}`,bytes:bytes.length,sha256:sha(bytes)});
}
const api='https://architectural-model-cloud-mvp.kts-nguyentri.workers.dev/api/projects/965a4424-7302-447d-8096-0f9bc9f46c7d/';
for(const [endpoint,name] of [['model','model.glb'],['metadata','metadata.json']]) {
  const res=await fetch(api+endpoint,{signal:AbortSignal.timeout(60000)});assert.equal(res.status,200);
  const bytes=Buffer.from(await res.arrayBuffer());
  if(name==='metadata.json') assert.equal(JSON.parse(bytes).validation.passed,true);
  await fs.mkdir(root+'/site/shared/dist/current',{recursive:true});await fs.writeFile(root+'/site/shared/dist/current/'+name,bytes);
  records.push({route:'/shared/dist/current/'+name,bytes:bytes.length,sha256:sha(bytes),source:api+endpoint});
}
const differences=names.filter(name=>records.find(f=>f.route==='/a/'+name).sha256!==records.find(f=>f.route==='/b/'+name).sha256);
assert.deepEqual(differences.sort(),['sketch-controller.js','sketch.css','styles.css']);
const manifest={createdAt:new Date().toISOString(),baselineA:m.baselineVersion,baselineB:'05729448-a946-435b-be6f-a8e9ef915604',differences:[...differences,'viewer-shell.js (B only)'],records};
await fs.writeFile(root+'/manifest.json',JSON.stringify(manifest,null,2));
console.log(JSON.stringify(manifest,null,2));
