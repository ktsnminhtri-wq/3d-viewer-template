import test from 'node:test';
import assert from 'node:assert/strict';import {Document,NodeIO} from '@gltf-transform/core';import {mergeStaticLines,hasIdentitySensitiveLines} from './merge-static-lines.mjs';import validator from 'gltf-validator';

function lineRows(document) {
 const rows=[];
 for(const scene of document.getRoot().listScenes())scene.traverse(node=>{
  const m=node.getWorldMatrix();
  for(const p of node.getMesh()?.listPrimitives()||[])if(p.getMode()===1){
   const a=p.getAttribute('POSITION').getArray(),idx=p.getIndices()?.getArray(),count=idx?.length??a.length/3;
   const point=i=>{const k=(idx?idx[i]:i)*3,x=a[k],y=a[k+1],z=a[k+2];return [m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]];};
   for(let i=0;i<count;i+=2)rows.push([point(i),point(i+1)].map(p=>p.join(',')).sort().join('|'));
  }
 });return rows.sort();
}
function compareLineRows(a,b){assert.deepEqual(a,b);return {status:'PASS',segments:a.length};}

test('static LINE merge preserves coordinates, COLOR/UV, alpha and identity-sensitive data',async()=>{
const d=new Document(),b=d.createBuffer(),s=d.createScene(),mat=d.createMaterial('opaque'),pos=d.createAccessor().setType('VEC3').setArray(new Float32Array([0,0,0,1,2,3])).setBuffer(b),col=d.createAccessor().setType('VEC4').setArray(new Uint8Array([255,0,0,255,0,255,0,128])).setNormalized(true).setBuffer(b),uv=d.createAccessor().setType('VEC2').setArray(new Float32Array([0,1,1,0])).setBuffer(b),mesh=d.createMesh().addPrimitive(d.createPrimitive().setMode(1).setAttribute('POSITION',pos).setAttribute('COLOR_0',col).setAttribute('TEXCOORD_0',uv).setMaterial(mat));for(let i=0;i<3;i++)s.addChild(d.createNode().setMesh(mesh).setTranslation([10*i,20,30]).setScale([i===1?-2:1,2,3]));
const protectedNode=d.createNode('guide-anchor').setMesh(mesh).setTranslation([80,0,0]);s.addChild(protectedNode);const blend=d.createMaterial('blend').setAlphaMode('BLEND'),blendMesh=d.createMesh().addPrimitive(d.createPrimitive().setMode(1).setAttribute('POSITION',pos).setMaterial(blend)),blendNode=d.createNode().setMesh(blendMesh);s.addChild(blendNode);const custom=d.createMesh().addPrimitive(d.createPrimitive().setMode(1).setAttribute('POSITION',pos).setAttribute('_LINE_ID',d.createAccessor().setType('SCALAR').setArray(new Float32Array([1,2])).setBuffer(b)).setMaterial(mat)),customNode=d.createNode().setMesh(custom);s.addChild(customNode);
const beforeLines=lineRows(d),io=new NodeIO(),before=await io.writeBinary(d),identity=hasIdentitySensitiveLines(d);assert.equal(identity,true);const report=mergeStaticLines(d);assert.equal(report.groups.length,1);assert.equal(report.groups[0].segments,3);assert.equal(protectedNode.getMesh(),mesh);assert.equal(blendNode.getMesh(),blendMesh);assert.equal(customNode.getMesh(),custom);const merged=d.getRoot().listMeshes().find(m=>m.getName()==='static-lines-merged'),p=merged.listPrimitives()[0];assert.equal(p.getMaterial(),mat);assert.deepEqual(Array.from(p.getAttribute('COLOR_0').getArray()),Array.from(col.getArray()).flatMap(()=>[]).concat(...Array.from({length:3},()=>Array.from(col.getArray()))));assert.equal(p.getAttribute('COLOR_0').getNormalized(),true);assert.deepEqual(Array.from(p.getAttribute('TEXCOORD_0').getArray()),[].concat(...Array.from({length:3},()=>Array.from(uv.getArray()))));
const after=await io.writeBinary(d),positions=compareLineRows(beforeLines,lineRows(d)),validation=await validator.validateBytes(after,{maxIssues:1000});assert.equal(positions.status,'PASS');assert.equal(validation.issues.numErrors,0);
});
