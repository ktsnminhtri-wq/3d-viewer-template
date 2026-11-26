import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const source = readFileSync(new URL('../sketch-controller.js', import.meta.url), 'utf8');
const code = source.slice(source.indexOf('const GUIDE_WALL_SNAP_SIN'), source.indexOf('const STROKE_VISIBILITY_MODES'));
const frame = vm.runInNewContext(`${code}\nextrudedGuideFrame`);
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-9, `${a} != ${b}`);
test('extrudes line along view and centers the guide', () => {
 const f=frame({x:0,y:0,z:0},{x:2,y:0,z:0},{x:0,y:-1,z:-1},10);
 near(f.normal.x,0); near(f.normal.y,Math.SQRT1_2); near(f.normal.z,-Math.SQRT1_2);
 near(f.origin.x,1); near(f.width,2.5); near(f.height,10);
});
test('snaps near-vertical wall and horizontal model axis with up-facing y', () => {
 const f=frame({x:0,y:0,z:0},{x:2,y:0,z:.1},{x:0,y:-1,z:0},10);
 near(f.normal.x,0); near(f.normal.y,0); near(Math.abs(f.normal.z),1);
 near(f.xAxis.x,1); near(f.yAxis.y,1);
});
test('ISO floor line along X produces an axis-aligned vertical wall', () => {
 const pitch=35*Math.PI/180;
 const f=frame({x:0,y:2,z:0},{x:2,y:2,z:.05},{x:0,y:-Math.sin(pitch),z:-Math.cos(pitch)},10,true);
 assert.ok(Math.acos(Math.abs(f.normal.z))*180/Math.PI < .5);
 near(f.normal.y,0); near(f.yAxis.y,1); near(f.origin.y - f.height/2,2); near(f.origin.y,7);
});
test('diagonal floor line produces a vertical wall', () => {
 const f=frame({x:1,y:2,z:3},{x:3,y:2,z:4},{x:0,y:-.5,z:-.866},10,true);
 near(f.normal.y,0); near(f.yAxis.y,1); near(f.normal.x*f.xAxis.x+f.normal.z*f.xAxis.z,0);
});
test('rejects zero and parallel directions', () => {
 assert.equal(frame({x:0,y:0,z:0},{x:0,y:0,z:0},{x:0,y:0,z:1},1),null);
 assert.equal(frame({x:0,y:0,z:0},{x:1,y:0,z:0},{x:1,y:0,z:0},1),null);
});
