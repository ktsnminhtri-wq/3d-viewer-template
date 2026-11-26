import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const root=new URL('../reports/zoom-desktop-promotion/',import.meta.url);
const read=async file=>JSON.parse(await readFile(new URL(file,root),'utf8'));
const summary={fixtures:[],benchmark:null};
const camera=c=>{
  assert.ok([c.radius,c.fov,c.near,c.far,...Object.values(c.target)].every(Number.isFinite),'finite camera');
  assert.ok(c.radius>0&&c.fov>0&&c.near>0&&c.far>c.near,'camera bounds');
};
for(const fixture of ['5towers','small','heavy']){
  const files=fixture==='5towers'?['matrix-main.json','iso-tower-probe.json']:['prototype-current-regression.json'];
  const cases=[];
  for(const file of files){
    const data=await read(fixture+'/'+file);assert.equal(data.normalPath.debugPanel,false);
    for(const p of data.results){
      assert.equal(p.visibility,'visible','visible regression tab');
      assert.ok(!Object.keys(p.metrics).some(k=>k.startsWith('debug.')||k.startsWith('hit.debug.')),'no debug work');
      if(p.anchor){
        const a=p.anchor;for(const c of [a.before,a.afterIn,a.after])camera(c);
        assert.ok(a.driftIn<.001&&a.drift<.001,'anchor stable');
        assert.ok(Math.abs(a.before.fov-a.afterIn.fov)<1e-6&&Math.abs(a.before.fov-a.after.fov)<1e-6,'fixed FOV');
        assert.ok(a.depth>=-1&&a.depth<=1,'reference point inside clip interval');
        if(!a.hit)assert.ok(Math.hypot(...['x','y','z'].map(k=>a.before.target[k]-a.afterIn.target[k]))<1e-8,'miss preserves target');
        cases.push({name:p.name,hit:a.hit,driftIn:a.driftIn,driftOut:a.drift,fov:a.after.fov});
      }else if(p.camera){
        camera(p.camera.before);camera(p.camera.after);
        assert.ok(Math.abs(p.camera.before.fov-p.camera.after.fov)<1e-6,'transition wheel fixed FOV');
        assert.equal(p.camera.before.mode,p.camera.after.mode);
        if(p.name==='face-wheel')assert.equal(p.camera.before.mode,'face');
        cases.push({name:p.name,mode:p.camera.after.mode,fov:p.camera.after.fov});
      }else if(p.name==='settled-idle'){
        assert.equal(p.renders,0);assert.equal(p.cameraEvents,0);
        assert.ok(!Object.keys(p.metrics).some(k=>k.startsWith('hit.')||k.startsWith('debug.')));
      }
    }
  }
  summary.fixtures.push({fixture,validation:'PASS',cases});
}
const bench=await read('5towers/prototype-current-sequence.json');
assert.equal(bench.normalPath.debugPanel,false);
const zoom=bench.results.find(p=>p.name.startsWith('zoom-'));
const hits=Object.entries(zoom.metrics).filter(([k])=>k.startsWith('hit.')).map(([,v])=>v);
const count=hits.reduce((n,v)=>n+v.n,0);
assert.equal(zoom.visibility,'visible');assert.ok(zoom.wheels>=15&&count<=2,'cache retained during burst');
summary.benchmark={wheelEvents:zoom.wheels,hitTests:count,hitTotalMs:hits.reduce((n,v)=>n+v.n*v.avg,0),frame:zoom.metrics['frame.interval'],handler:zoom.metrics['prototype.total']};
await writeFile(new URL('summary.json',root),JSON.stringify(summary,null,2));
console.log(JSON.stringify(summary,null,2));
