import fs from'node:fs/promises';import assert from'node:assert/strict';
const dir='.wrangler/zoom-rollout/evidence',summary=[];
for(const name of ['5towers','heavy','school','5towers-rollback']){
const d=JSON.parse(await fs.readFile(dir+'/'+name+'.json')),rec=l=>d.records.find(r=>r.label===l);
for(const r of d.records){assert.ok(r.depth>=-1&&r.depth<=1,name+'/'+r.label+' clipping');assert.ok(!r.contextLost);assert.ok(Object.values(r.target).every(Number.isFinite));}
const face=rec('face');assert.equal(face.viewMode,'face');assert.ok(face.alignment>.999);assert.ok(Math.hypot(...['x','y','z'].map(k=>face.target[k]-d.confirmed.position[k]))<d.diagonal*1e-6);
for(const [l,mode,fov]of [['face','face',1],['face-wheel','face',1],['face-to-perspective','perspective',35],['perspective-to-iso','iso',1],['iso-to-perspective','perspective',35]]){const r=rec(l);assert.equal(r.viewMode,mode);if(d.rollback&&l==='face-wheel')assert.ok(r.fieldOfView<1,'native Face lens zoom');else assert.ok(Math.abs(r.fieldOfView-fov)<1e-6,name+'/'+l+' FOV');}
for(const mode of ['perspective','iso']){const a=rec(mode+'-wheel-before'),b=rec(mode+'-wheel-after');assert.ok(b.orbit.radius<a.orbit.radius||d.rollback);if(!d.rollback)assert.ok(Math.abs(a.fieldOfView-b.fieldOfView)<1e-6);else assert.ok(b.fieldOfView<a.fieldOfView,'native lens wheel restored');}
const reset=rec('reset-after-wheels'),initial=rec('reset-before-face');assert.ok(Math.hypot(...['x','y','z'].map(k=>reset.target[k]-initial.target[k]))<d.diagonal*1e-6);
assert.equal(d.idle.events.filter(e=>e.ms>d.idle.durationMs-6000).length,0);
summary.push({fixture:d.fixture,rollback:d.rollback,result:'PASS',faceAlignment:face.alignment,phases:d.records.length,idleMs:d.idle.durationMs,finalRenders:d.idle.samples.at(-1).renderCount,wheels:['perspective','iso'].map(mode=>({mode,beforeFov:rec(mode+'-wheel-before').fieldOfView,afterFov:rec(mode+'-wheel-after').fieldOfView,beforeRadius:rec(mode+'-wheel-before').orbit.radius,afterRadius:rec(mode+'-wheel-after').orbit.radius}))});
}
await fs.writeFile(dir+'/summary.json',JSON.stringify(summary,null,2));console.log(summary);

