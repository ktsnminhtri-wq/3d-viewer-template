import {NodeIO} from '@gltf-transform/core';import {ALL_EXTENSIONS} from '@gltf-transform/extensions';import {readFile,writeFile} from 'node:fs/promises';
const document=await new NodeIO().registerExtensions(ALL_EXTENSIONS).read('experimental/camera-audit/control/model.glb');
const metadata=JSON.parse(await readFile('dist/current/metadata.json','utf8'));const c=metadata.bounds.center;
let min=Infinity,max=-Infinity;
for(const node of document.getRoot().listNodes()){
 const mesh=node.getMesh();if(!mesh)continue;const m=node.getWorldMatrix();
 for(const primitive of mesh.listPrimitives()){const a=primitive.getAttribute('POSITION')?.getArray();if(!a)continue;for(let i=0;i<a.length;i+=3){const x=m[0]*a[i]+m[4]*a[i+1]+m[8]*a[i+2]+m[12],y=m[1]*a[i]+m[5]*a[i+1]+m[9]*a[i+2]+m[13],z=m[2]*a[i]+m[6]*a[i+1]+m[10]*a[i+2]+m[14];const d=(x-c[0]+y-c[1]+z-c[2])/Math.sqrt(3);min=Math.min(min,d);max=Math.max(max,d);}}
}
const near=1200.1921546621181;
const result={direction:[1/Math.sqrt(3),1/Math.sqrt(3),1/Math.sqrt(3)],minProjection:min,maxProjection:max,firstClippingRadius:near+max,completeClippingRadius:near+min};
await writeFile('experimental/camera-audit/support.json',JSON.stringify(result,null,2));console.log(result);
