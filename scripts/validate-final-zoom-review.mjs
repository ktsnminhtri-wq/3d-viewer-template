import {readFile,writeFile} from 'node:fs/promises';import assert from 'node:assert/strict';
const root='.wrangler/zoom-final-review/evidence',summary={fixtures:[]};
for(const fixture of ['5towers','small','heavy','school']){
 const d=JSON.parse(await readFile(`${root}/${fixture}/prototype-regression.json`));assert.equal(d.results.length,17);assert.equal(d.normalPath.debugPanel,false);assert.deepEqual(d.viewport,{width:1280,height:720});
 const cases=[],limitations=[];let faceVerified=true;
 for(const p of d.results){
  if(p.anchor){const a=p.anchor,changed=!a.hit&&Object.entries(p.reverse.metrics).some(([k,v])=>k.startsWith('hit.')&&k.endsWith('.yes')&&v.n>0);
   assert.ok(a.driftIn<.001&&(changed||a.drift<.001),fixture+'/'+p.name+' drift');
   assert.ok(Math.abs(a.before.fov-a.afterIn.fov)<1e-6&&Math.abs(a.before.fov-a.after.fov)<1e-6);
   assert.ok(a.afterIn.radius<a.before.radius);if(a.hit)assert.ok(a.depth>=-1&&a.depth<=1,fixture+'/'+p.name+' render clip');
   if(!a.hit)assert.ok(Math.hypot(...['x','y','z'].map(k=>a.before.target[k]-a.afterIn.target[k]))<1e-8);
   if(changed)limitations.push(p.name+': reverse MISS→HIT acquires new anchor; reverse-hit drift not measured');
   cases.push({name:p.name,hit:a.hit,driftIn:a.driftIn,driftOut:a.drift,renderDepth:a.depth,fov:a.after.fov});
  }else if(p.camera){assert.equal(p.camera.before.mode,p.camera.after.mode);assert.ok(Math.abs(p.camera.before.fov-p.camera.after.fov)<1e-6);if(p.name==='face-wheel'&&p.camera.before.mode!=='face'){if(fixture!=='school')assert.equal(p.camera.before.mode,'face');faceVerified=false;limitations.push('School Face entry UNVERIFIED: double-click test point did not enter Face; do not certify full PASS');}}
  else if(p.name==='settled-idle'){if(fixture==='school'&&p.renders!==0){faceVerified=false;limitations.push('School settled-idle expected0 renders, observed '+p.renders+'; cameraEvents='+p.cameraEvents+'; NOT PASS');}else assert.equal(p.renders,0);assert.equal(p.cameraEvents,0);assert.ok(!Object.keys(p.metrics).some(k=>k.startsWith('hit.')));}
 }
 for(const mode of ['perspective','iso'])assert.ok(cases.some(c=>c.name.startsWith(mode)&&c.hit));
 summary.fixtures.push({fixture,result:faceVerified?'PASS':'NOT FULL PASS',phases:17,cases,limitations});
}
summary.result=summary.fixtures.every(f=>f.result==='PASS')?'PASS':'NOT FULL PASS';await writeFile(root+'/summary.json',JSON.stringify(summary,null,2));console.log(summary.fixtures.map(f=>({fixture:f.fixture,result:f.result,limitations:f.limitations})));if(summary.result!=='PASS')process.exitCode=1;
