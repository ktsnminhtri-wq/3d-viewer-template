import test from 'node:test';
import assert from 'node:assert/strict';
import {anchoredStep,normalizeWheel} from '../dist/desktop-zoom-clipping-release/payload/zoom-interaction.js';
const base={target:{x:0,y:0,z:0},anchor:{x:2,y:1,z:3},radius:20,delta:-72,diagonal:10,minRadius:.1,maxRadius:100,distance:18,iso:false};
test('pinhole anchor invariance and inverse wheel at multiple model scales',()=>{
  for(const d of [.001,10,10000]){
    const f=d/10,b={...base,diagonal:d,radius:base.radius*f,distance:base.distance*f,minRadius:base.minRadius*f,maxRadius:base.maxRadius*f,anchor:{x:2*f,y:f,z:3*f}};
    const a=anchoredStep(b),eye={x:0,y:0,z:b.radius};
    const eyeAfter={x:a.target.x,y:a.target.y,z:a.target.z+a.radius};
    for(const k of ['x','y','z'])assert.ok(Math.abs((eyeAfter[k]-b.anchor[k])-(eye[k]-b.anchor[k])*a.scale)<1e-8*d);
    const back=anchoredStep({...b,target:a.target,radius:a.radius,distance:b.distance*a.scale,delta:72});
    assert.ok(Math.abs(back.radius-b.radius)<1e-10*d);
    assert.ok(Math.hypot(...Object.values(back.target))<1e-10*d);
  }
});
test('background fallback preserves target',()=>{
  const a=anchoredStep({...base,anchor:base.target});assert.deepEqual(a.target,base.target);
});
test('surface, step and target-shift guards across extreme wheel values',()=>{
  for(const delta of [-1e6,-72,72,1e6])for(const distance of [.021,1,18,1000]){
    const a=anchoredStep({...base,delta,distance});
    assert.ok(a.radius>=base.minRadius&&a.radius<=base.maxRadius);
    assert.ok(distance*a.scale>=base.diagonal*.002-1e-12);
    assert.ok(Math.abs(1-a.scale)*distance<=base.diagonal*.2+1e-12);
    assert.ok(Math.hypot(a.target.x,a.target.y,a.target.z)<=base.diagonal*.08+1e-12);
  }
});
test('ISO uses relative scale rather than raw world-distance overview cap',()=>{
  const a=anchoredStep({...base,iso:true,radius:600,distance:600,maxRadius:1800});
  assert.ok(Math.abs(a.scale-Math.exp(-72*.0012))<1e-12);
});
test('invalid camera input rejected and all wheel units normalized',()=>{
  for(const radius of [0,NaN,Infinity])assert.equal(anchoredStep({...base,radius}),null);
  assert.equal(normalizeWheel({deltaY:2,deltaMode:1},720),36);
  assert.equal(normalizeWheel({deltaY:2,deltaMode:2},720),1440);
  assert.equal(normalizeWheel({deltaY:2,deltaMode:0},720),2);
});
test('queued burst approaches the gap without crossing it; below-gap camera never teleports',()=>{
  let b={...base,radius:1,distance:.1,minRadius:1e-6};
  for(let n=0;n<200;n++){
    const a=anchoredStep(b);assert.ok(a);
    b={...b,target:a.target,radius:a.radius,distance:b.distance*a.scale};
    assert.ok(b.distance>=base.diagonal*.002-1e-12);
  }
  const a=anchoredStep({...base,distance:.001});assert.equal(a.scale,1);
  for(const radius of [base.minRadius,base.maxRadius])for(const delta of [-1e6,1e6]){
    const a=anchoredStep({...base,radius,delta});assert.ok(a.radius>=base.minRadius&&a.radius<=base.maxRadius);
  }
});
