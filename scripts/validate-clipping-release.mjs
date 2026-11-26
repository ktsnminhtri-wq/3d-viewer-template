import {readFile,writeFile} from 'node:fs/promises';import assert from 'node:assert/strict';
const dir='.wrangler/clipping-release/evidence',read=async n=>JSON.parse(await readFile(dir+'/'+n+'.json'));
const summary={fixtures:[],school:null};
const fixtures=['heavy','control','small','5towers'];
try{await read('candidate-school');fixtures.push('school');summary.school={result:'PASS',states:10};}catch(e){if(e.code==='ENOENT')summary.school={result:'UNVERIFIED',reason:'browser loading incomplete; no new school PASS'};else throw e;}
const baseline=await read('baseline-heavy');assert.ok(baseline.records.find(s=>s.label==='reset').depth<-1);assert.ok(baseline.records.find(s=>s.label==='iso-close').depth<-1);
summary.before=baseline.records.filter(s=>['reset','iso-close','iso-to-perspective'].includes(s.label)).map(s=>({label:s.label,radius:s.orbit.radius,near:s.near,far:s.far,depth:s.depth}));
for(const fixture of fixtures){
  const data=await read('candidate-'+fixture);assert.equal(data.records.length,10);const initial=data.records[0];
  for(const s of data.records){
    assert.equal(s.adapter,'active');assert.equal(s.bounds.source,'metadata');assert.equal(s.contextLost,false);assert.ok(s.hit&&s.depth>=-1&&s.depth<=1,fixture+'/'+s.label+' rendered hit depth');
    assert.ok([s.orbit.radius,s.fov,s.near,s.far].every(Number.isFinite));assert.ok(s.near>0&&s.far>s.near);
    assert.ok(Math.abs(s.near-s.expectedClip.near)<1e-6&&Math.abs(s.far-s.expectedClip.far)<1e-6,'clip matches proven formula');
    for(const k of ['x','y','z'])assert.equal(s.scale[k],1);
    if(s.label!=='face')for(const [i,k] of ['x','y','z'].entries())assert.ok(Math.abs(s.target[k]-data.metadata.center[i])<1e-7,'metadata target stable');
    assert.equal(Number.parseFloat(s.declaredFov),s.mode==='perspective'?35:1,'declared FOV regression');
    if(s.mode==='iso')assert.ok(s.orbit.radius>=s.limits.minRadius-1e-6&&s.orbit.radius<=s.limits.maxRadius+1e-6);
    if(s.label.includes('reset'))assert.ok(Math.abs(s.orbit.radius-initial.orbit.radius)<1e-6,'reset radius stable');
  }
  const iso=data.records.find(s=>s.label==='iso-close'),persp=data.records.find(s=>s.label==='iso-to-perspective');assert.ok(Math.abs(iso.orbit.theta-persp.orbit.theta)<1e-9&&Math.abs(iso.orbit.phi-persp.orbit.phi)<1e-9);assert.ok(persp.orbit.radius>=data.records[0].diagonal*.55-1e-6);assert.equal(data.records.find(s=>s.label==='face').mode,'face');
  summary.fixtures.push({fixture,result:'PASS',states:data.records.map(s=>({label:s.label,radius:s.orbit.radius,near:s.near,far:s.far,depth:s.depth,fov:s.fov,target:s.target}))});
}
const heavy=await read('candidate-heavy'),control=await read('candidate-control');
for(let i=0;i<10;i++){
  for(const key of ['near','far','fov'])assert.ok(Math.abs(heavy.records[i][key]-control.records[i][key])<1e-6,'instance/control '+key);
  assert.ok(Math.abs(heavy.records[i].orbit.radius-control.records[i].orbit.radius)<1e-6);
  for(const key of ['x','y','z'])assert.ok(Math.abs(heavy.records[i].target[key]-control.records[i].target[key])<1e-6);
}
summary.instancedControl='camera target/radius/limits/clipping consistent';
await writeFile(dir+'/summary.json',JSON.stringify(summary,null,2));console.log(summary.fixtures.map(s=>({fixture:s.fixture,result:s.result})),summary.school);
