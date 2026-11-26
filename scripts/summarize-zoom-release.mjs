import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const root='.wrangler/zoom-release/evidence';
const summary={fixtures:[],benchmark:null};
for(const fixture of ['small','5towers','heavy']){
  const data=JSON.parse(await readFile(`${root}/${fixture}/prototype-regression.json`));
  assert.equal(data.normalPath.debugPanel,false);
  const cases=[],clippingFailures=[],reverseAnchorChanges=[];
  for(const p of data.results){
    assert.equal(p.visibility,'visible');
    if(p.anchor){
      const a=p.anchor;
      const changedOnReverse=!a.hit&&Object.entries(p.reverse.metrics).some(([k,v])=>k.startsWith('hit.')&&k.endsWith('.yes')&&v.n>0);
      assert.ok(a.driftIn<.001&&(changedOnReverse||a.drift<.001),p.name+' anchor');
      if(changedOnReverse)reverseAnchorChanges.push({name:p.name,first:'MISS',reverse:'HIT',oldTargetDriftPx:a.drift,reverseHitDrift:'not measured — new anchor'});
      assert.ok(Math.abs(a.before.fov-a.afterIn.fov)<1e-6&&Math.abs(a.before.fov-a.after.fov)<1e-6,p.name+' FOV');
      assert.ok(a.afterIn.radius<a.before.radius,p.name+' dolly responds');
      if(!(a.depth>=-1&&a.depth<=1))clippingFailures.push({name:p.name,depth:a.depth,near:a.before.near,radius:a.before.radius});
      if(!a.hit)assert.ok(Math.hypot(...['x','y','z'].map(k=>a.before.target[k]-a.afterIn.target[k]))<1e-8);
      cases.push({name:p.name,hit:a.hit,driftIn:a.driftIn,driftOut:a.drift,fov:a.after.fov});
    }else if(p.camera){assert.equal(p.camera.before.mode,p.camera.after.mode);assert.ok(Math.abs(p.camera.before.fov-p.camera.after.fov)<1e-6);if(p.name==='face-wheel')assert.equal(p.camera.before.mode,'face','actual Face entry');}
    else if(p.name==='settled-idle'){assert.equal(p.renders,0);assert.equal(p.cameraEvents,0);assert.ok(!Object.keys(p.metrics).some(k=>k.startsWith('hit.')));}
  }
  for(const mode of ['perspective','iso'])assert.ok(cases.some(c=>c.name.startsWith(mode)&&c.hit),fixture+' '+mode+' has surface-hit coverage');
  summary.fixtures.push({fixture,navigation:reverseAnchorChanges.length?'LIMITED — reverse acquired new anchor':'PASS',clipping:clippingFailures.length?'FAIL':'PASS',clippingFailures,reverseAnchorChanges,cases});
}
const bench=JSON.parse(await readFile(`${root}/5towers/prototype-sequence.json`));
const zoom=bench.results.find(p=>p.name.startsWith('zoom-'));
const hits=Object.entries(zoom.metrics).filter(([key])=>key.startsWith('hit.')).map(([,v])=>v);
assert.equal(zoom.visibility,'visible');assert.ok(zoom.wheels>=15);assert.equal(hits.reduce((n,v)=>n+v.n,0),1,'one hit per stationary burst');
summary.benchmark={wheelEvents:zoom.wheels,hitTests:1,hitTotalMs:hits.reduce((n,v)=>n+v.n*v.avg,0),frame:zoom.metrics['frame.interval'],handler:zoom.metrics['wheel.dispatch']};
const rollback=JSON.parse(await readFile(`${root}/heavy/default-regression.json`));
const native=rollback.results[0];assert.equal(native.name,'native-rollback-wheel');assert.notEqual(native.camera.before.fov,native.camera.after.fov,'native lens zoom restored');
const heavy=JSON.parse(await readFile(`${root}/heavy/prototype-regression.json`));
const anchoredBefore=heavy.results.find(p=>p.name==='perspective-facade').anchor.before;
for(const key of ['radius','near','far','fov'])assert.ok(Math.abs(native.camera.before[key]-anchoredBefore[key])<1e-6,'baseline camera unchanged '+key);
summary.rollback={restored:'native FOV/radius wheel',before:native.camera.before,after:native.camera.after,heavyClippingExistsBeforeAnchoredZoom:native.camera.before.near>native.camera.before.radius};
summary.overall=summary.fixtures.some(f=>f.clipping==='FAIL')?'NOT FULL PASS — baseline clipping unresolved':'PASS';
await writeFile(`${root}/summary.json`,JSON.stringify(summary,null,2));console.log(JSON.stringify(summary,null,2));
if(summary.overall!=='PASS')process.exitCode=1;
