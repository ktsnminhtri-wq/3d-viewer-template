import {joinPrimitives} from '@gltf-transform/functions';

const marked=p=>Object.keys(p.getExtras()).length>0||p.listExtensions().length>0||/guide|measure|sketch|anchor|reference|annotation|hotspot|section|identity|(?:^|[_: -])(?:guid|uuid|id)(?:[:=_ -]|$)/i.test(p.getName());
export function hasIdentitySensitiveLines(document){
 if(document.getRoot().listScenes().length!==1||document.getRoot().listAnimations().length)return true;
 for(const node of document.getRoot().listNodes())if(node.getMesh()?.listPrimitives().some(p=>p.getMode()===1)){
  for(let parent=node;parent;parent=parent.getParentNode())if(marked(parent))return true;
  if(marked(node.getMesh())||node.getMesh().listPrimitives().some(p=>marked(p)))return true;
 }
 return false;
}
export function mergeStaticLines(document){
 const root=document.getRoot(),report={groups:[],preserved:[],maxBakeError:0};
 if(root.listAnimations().length||root.listScenes().length!==1){report.preserved.push({reason:'animation or multiple scenes: no static merge'});return report;}
 const materials=new Map(root.listMaterials().map((m,i)=>[m,i]));
 for(const [sceneIndex,scene]of root.listScenes().entries()){
  const groups=new Map();
  scene.traverse(node=>{const mesh=node.getMesh();if(!mesh)return;let reason;
   let protectedAncestor=false;for(let parent=node;parent;parent=parent.getParentNode())if(marked(parent))protectedAncestor=true;
   if(node.getSkin()||protectedAncestor||marked(mesh))reason='identity/extension/skin protected';
   else if(!mesh.listPrimitives().length||mesh.listPrimitives().some(p=>p.getMode()!==1))reason='non-LINES or mixed mesh protected';
   else if(mesh.listPrimitives().some(p=>marked(p)||p.listTargets().length||p.getMaterial()?.getAlphaMode()!=='OPAQUE'||p.listSemantics().some(s=>!['POSITION','COLOR_0','TEXCOORD_0','TEXCOORD_1'].includes(s))))reason='alpha/morph/custom attribute protected';
   if(reason){report.preserved.push({node:node.getName(),reason});return;}
   const matrix=node.getWorldMatrix();if(!matrix.every(Number.isFinite)){report.preserved.push({node:node.getName(),reason:'invalid world matrix'});return;}
   for(const [primitiveIndex,primitive]of mesh.listPrimitives().entries()){
    const key=JSON.stringify([materials.get(primitive.getMaterial()),1,!!primitive.getIndices(),primitive.getIndices()?.getComponentType(),primitive.listSemantics().sort().map(s=>{const a=primitive.getAttribute(s);return [s,a.getType(),a.getComponentType(),a.getNormalized()];})]);
    if(!groups.has(key))groups.set(key,[]);groups.get(key).push({node,mesh,primitive,primitiveIndex,matrix});
   }
  });
  for(const entries of groups.values()){
   if(entries.length<2)continue;
   const origin=entries[0].matrix.slice(12,15),clones=[],sources=[];let valid=true,indexStart=0,maxError=0;
   for(const e of entries){const pos=e.primitive.getAttribute('POSITION');if(pos.getComponentType()!==5126||pos.getNormalized()){valid=false;break;}const m=e.matrix,array=new Float32Array(pos.getCount()*3);
    for(let i=0;i<pos.getCount();i++){const a=pos.getArray(),x=a[i*3],y=a[i*3+1],z=a[i*3+2],w=1/(m[3]*x+m[7]*y+m[11]*z+m[15]),v=[(m[0]*x+m[4]*y+m[8]*z+m[12])*w,(m[1]*x+m[5]*y+m[9]*z+m[13])*w,(m[2]*x+m[6]*y+m[10]*z+m[14])*w];for(let k=0;k<3;k++){const expected=v[k];array[i*3+k]=expected-origin[k];maxError=Math.max(maxError,Math.abs(array[i*3+k]+origin[k]-expected));}}
    if(maxError>1e-4){valid=false;break;}
    const clone=e.primitive.clone(),accessor=pos.clone().setArray(array);clone.setAttribute('POSITION',accessor);clones.push({clone,accessor});const count=e.primitive.getIndices()?.getCount()??pos.getCount();sources.push({node:root.listNodes().indexOf(e.node),nodeName:e.node.getName(),primitive:e.primitiveIndex,indexStart,indexCount:count,worldMatrix:e.matrix});indexStart+=count;
   }
   if(!valid){for(const c of clones){c.clone.dispose();c.accessor.dispose();}report.preserved.push({reason:'unsupported position storage or precision budget exceeded'});continue;}
   let joined;try{joined=joinPrimitives(clones.map(c=>c.clone));}finally{for(const c of clones){c.clone.dispose();c.accessor.dispose();}}
   const mesh=document.createMesh('static-lines-merged').addPrimitive(joined),node=document.createNode('static-lines-merged').setMesh(mesh).setTranslation(origin);scene.addChild(node);
   const consumed=new Map();for(const e of entries){if(!consumed.has(e.node))consumed.set(e.node,new Set());consumed.get(e.node).add(e.primitive);}
   // A group may consume only part of a multi-material line mesh. Use a
   // node-owned mesh for remaining primitives; never edit a shared Mesh.
   for(const [sourceNode,primitives]of consumed){const remaining=sourceNode.getMesh().listPrimitives().filter(p=>!primitives.has(p));if(remaining.length){const owned=sourceNode.getMesh().clone();for(const p of owned.listPrimitives())if(primitives.has(p))owned.removePrimitive(p);sourceNode.setMesh(owned);}else{sourceNode.setMesh(null);if(!sourceNode.listChildren().length&&!sourceNode.getCamera())sourceNode.dispose();}}
   report.maxBakeError=Math.max(report.maxBakeError,maxError);report.groups.push({scene:sceneIndex,material:materials.get(joined.getMaterial()),mode:1,origin,segments:indexStart/2,sources});
  }
 }
 return report;
}
