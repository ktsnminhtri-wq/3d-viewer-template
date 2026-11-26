import test from 'node:test';
import assert from 'node:assert/strict';
import {Document} from '@gltf-transform/core';
import {Matrix3,Matrix4,Vector3} from 'three';
import {mergeStaticTriangles} from './merge-static-triangles.mjs';
test('independent inverse transpose on rotated nonuniform and mirrored transforms',()=>{
 const d=new Document(),buf=d.createBuffer(),scene=d.createScene(),mat=d.createMaterial();
 const position=new Float32Array([0,0,0,1,0,1,0,1,1]);
 const base=new Vector3(-1,-1,1).normalize();
 function primitive(){return d.createPrimitive().setMaterial(mat).setAttribute('POSITION',d.createAccessor().setBuffer(buf).setType('VEC3').setArray(position.slice())).setAttribute('NORMAL',d.createAccessor().setBuffer(buf).setType('VEC3').setArray(new Float32Array([...base.toArray(),...base.toArray(),...base.toArray()])));}
 const q=[.2327088721,.332441895,.111842523,.90614091]; const len=Math.hypot(...q);const rot=q.map(x=>x/len);
 const a=d.createNode('rotated').setMesh(d.createMesh().addPrimitive(primitive())).setRotation(rot).setScale([2,3,5]);
 const b=d.createNode('mirror').setMesh(d.createMesh().addPrimitive(primitive())).setRotation(rot).setScale([-2,3,5]).setTranslation([8,0,0]);scene.addChild(a).addChild(b);
 const expected=[a,b].map(n=>base.clone().applyNormalMatrix(new Matrix3().getNormalMatrix(new Matrix4().fromArray(n.getWorldMatrix()))));
 const result=mergeStaticTriangles(d);assert.equal(result.groupCount,1);
 const prim=scene.listChildren().find(n=>n.getName()==='static-triangles-merged').getMesh().listPrimitives()[0];const normals=prim.getAttribute('NORMAL');
 for(let i=0;i<2;i++){const actual=new Vector3(...normals.getElement(i*3,[]));assert.ok(actual.distanceTo(expected[i])<1e-5,`actual ${actual.toArray()} expected ${expected[i].toArray()}`);}
});
