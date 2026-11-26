import {NodeIO} from '@gltf-transform/core';import {ALL_EXTENSIONS} from '@gltf-transform/extensions';import {writeFile} from 'node:fs/promises';
const doc=await new NodeIO().registerExtensions(ALL_EXTENSIONS).read('dist/current/model.glb');
const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];const offenders=[];
for(const node of doc.getRoot().listNodes()){
 const mesh=node.getMesh();if(!mesh)continue;const m=node.getWorldMatrix();let extent=0;
 for(const primitive of mesh.listPrimitives()){const a=primitive.getAttribute('POSITION')?.getArray();if(!a)continue;for(let i=0;i<a.length;i+=3){const p=[m[0]*a[i]+m[4]*a[i+1]+m[8]*a[i+2]+m[12],m[1]*a[i]+m[5]*a[i+1]+m[9]*a[i+2]+m[13],m[2]*a[i]+m[6]*a[i+1]+m[10]*a[i+2]+m[14]];for(let j=0;j<3;j++){min[j]=Math.min(min[j],p[j]);max[j]=Math.max(max[j],p[j]);}extent=Math.max(extent,Math.hypot(...p));}}
 offenders.push({node:node.getName(),mesh:mesh.getName(),hasInstancing:!!node.getExtension('EXT_mesh_gpu_instancing'),extent});
}
offenders.sort((a,b)=>b.extent-a.extent);const report={ignoredInstanceBounds:{min,max,size:max.map((v,i)=>v-min[i]),center:max.map((v,i)=>(v+min[i])/2)},offenders:offenders.slice(0,5)};
await writeFile('experimental/camera-audit/ignored-instance-bounds.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
