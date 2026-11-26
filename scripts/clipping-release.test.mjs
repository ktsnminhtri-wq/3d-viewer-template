import test from 'node:test';import assert from 'node:assert/strict';
import {canonicalBounds,orbitLimits,clippingPlanes} from '../dist/camera-clipping-release/payload/camera-framing.js';
test('validated metadata bounds only',()=>{
 const m={schemaVersion:3,validation:{passed:true},bounds:{min:[0,0,0],max:[10,2,5],size:[10,2,5],center:[5,1,2.5]}};
 assert.equal(canonicalBounds(m).source,'metadata');assert.equal(canonicalBounds({...m,validation:{passed:false}}),null);
 assert.equal(canonicalBounds({...m,bounds:{...m.bounds,size:[1,2,3]}}),null);
});
test('ISO has finite scale-derived limits and fits the whole model',()=>{
 for(const diagonal of [.01,18.415589483,1000]){const limits=orbitLimits({diagonal},1,true);assert.equal(limits.minRadius,diagonal);assert.ok(limits.fitRadius>diagonal);assert.equal(limits.maxRadius,limits.fitRadius*3);}
});
test('clipping encloses model, including close cameras, without far/1000 floor',()=>{
 for(const d of [.01,18.415589483,1000])for(const r of [0,d*.1,d,d*100]){const c=clippingPlanes(d,r);assert.ok(c.near>0&&c.far>c.near);assert.ok(c.near<=Math.max(d*1e-4,r-d/2));assert.ok(c.far>=r+d/2);}
});
