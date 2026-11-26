import fs from 'node:fs/promises';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
const dir='.wrangler/zoom-final-review',sha=b=>createHash('sha256').update(b).digest('hex');
const manifest=JSON.parse(await fs.readFile('dist/desktop-zoom-clipping-release/manifest.json'));
await fs.mkdir(dir+'/live',{recursive:true});
for(const f of manifest.preservedBaseline){const r=await fetch('https://app.tri-labs.com/'+f.path+'?finalZoomReview=20261004');assert.equal(r.status,200);const b=Buffer.from(await r.arrayBuffer());assert.equal(sha(b),f.sha256,'production drift '+f.path);await fs.writeFile(dir+'/live/'+f.path,b);}
for(const f of manifest.files)assert.equal(sha(await fs.readFile(dir+'/payload/'+f.path)),f.sha256,'ZIP extraction '+f.path);
let h=await fs.readFile('zoom-performance.js','utf8');
h=h.replace("record('hit.'+source+'.'+(value?'yes':'no'),performance.now()-start);return value;","if(active&&!measuredAnchor&&value)measuredAnchor={...value.position}; record('hit.'+source+'.'+(value?'yes':'no'),performance.now()-start);return value;");
h=h.replace('let rendererPatched=false,rendererEnvironment=null;','let rendererPatched=false,rendererEnvironment=null,renderClip=null;');
h=h.replace('  rendererPatched=true;',`  const scene=sceneOf(viewer),previous=scene.onBeforeRender;
  scene.onBeforeRender=function(renderer,currentScene,camera,...rest){previous.call(this,renderer,currentScene,camera,...rest);if(camera===scene.camera)renderClip={near:camera.near,far:camera.far,projection:camera.projectionMatrix.clone()};};
  rendererPatched=true;`);
h=h.replace('near:scene.camera.near,far:scene.camera.far','near:renderClip?.near??scene.camera.near,far:renderClip?.far??scene.camera.far');
h=h.replace('return scene.camera.position.clone().set(anchor.x,anchor.y,anchor.z).applyMatrix4(scene.target.matrixWorld).project(scene.camera).z;','const camera=scene.camera.clone();if(renderClip)camera.projectionMatrix.copy(renderClip.projection);return scene.camera.position.clone().set(anchor.x,anchor.y,anchor.z).applyMatrix4(scene.target.matrixWorld).project(camera).z;');
await fs.writeFile(dir+'/harness.js',h);
let s=await fs.readFile('scripts/zoom-clipping-release-server.mjs','utf8');
s=s.replaceAll('.wrangler/clipping-rollout/live',dir+'/live').replaceAll('dist/desktop-zoom-clipping-release/payload',dir+'/payload').replaceAll('.wrangler/zoom-clipping-release/evidence',dir+'/evidence').replace("path.join(root,'zoom-performance.js')","path.join(root,'.wrangler/zoom-final-review/harness.js')").replace('listen(8402','listen(8403');
await fs.writeFile('scripts/zoom-final-review-server.mjs',s);console.log('Fresh production baseline and ZIP payload match; test-only render projection probe prepared');
