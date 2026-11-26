import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import sharp from 'sharp';
const hash=b=>createHash('sha256').update(b).digest('hex');
const bytes=await fs.readFile('dist/current/model.glb');
const metaBytes=await fs.readFile('dist/current/metadata.json'),meta=JSON.parse(metaBytes);
assert.equal(hash(bytes),meta.output.sha256);assert.equal(bytes.length,meta.output.sizeBytes);
const jsonLength=bytes.readUInt32LE(12),j=JSON.parse(bytes.subarray(20,20+jsonLength)),bin=28+jsonLength;
const images=[];
for(const [index,image] of j.images.entries()) {
 const view=j.bufferViews[image.bufferView];
 const data=bytes.subarray(bin+(view.byteOffset||0),bin+(view.byteOffset||0)+view.byteLength);
 const m=await sharp(data).metadata();let mipBytes=0,w=m.width,h=m.height;
 while(true){mipBytes+=w*h*4;if(w===1&&h===1)break;w=Math.max(1,Math.floor(w/2));h=Math.max(1,Math.floor(h/2));}
 images.push({index,mime:image.mimeType,format:m.format,width:m.width,height:m.height,channels:m.channels,encodedBytes:data.length,rgbaBytes:m.width*m.height*4,mipBytes});
}
const sizes={512:0,1024:0,2048:0},formats={},dimensions={};
for(const i of images){formats[i.mime]=(formats[i.mime]||0)+1;const d=i.width+'x'+i.height;dimensions[d]=(dimensions[d]||0)+1;}
const attrs=new Set(),indices=new Set(),instances=new Set();
for(const mesh of j.meshes)for(const p of mesh.primitives){Object.values(p.attributes).forEach(i=>attrs.add(i));if(p.indices!==undefined)indices.add(p.indices);}
let instanceCount=0,instancedNodes=0;
for(const n of j.nodes){const a=n.extensions?.EXT_mesh_gpu_instancing?.attributes;if(a){instancedNodes++;Object.values(a).forEach(i=>instances.add(i));instanceCount+=j.accessors[Object.values(a)[0]].count;}}
const component={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4},types={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT2:4,MAT3:9,MAT4:16};
const views=set=>new Set([...set].map(i=>j.accessors[i].bufferView).filter(v=>v!==undefined));
const viewBytes=set=>[...set].reduce((s,i)=>s+j.bufferViews[i].byteLength,0);
const logical=set=>[...set].reduce((s,i)=>{const a=j.accessors[i];return s+a.count*component[a.componentType]*types[a.type];},0);
const all=new Set([...attrs,...indices,...instances]),imageViews=new Set(j.images.map(i=>i.bufferView));
const sum=k=>images.reduce((s,i)=>s+i[k],0);
const result={sha256:hash(bytes),metadataSha256:hash(metaBytes),fileBytes:bytes.length,jsonBytes:jsonLength,binBytes:bytes.readUInt32LE(20+jsonLength),extensions:j.extensionsUsed,images:images.length,textures:j.textures.length,materials:j.materials.length,primitives:j.meshes.reduce((s,m)=>s+m.primitives.length,0),formats,dimensions,encodedTextureBytes:sum('encodedBytes'),rgbaDecodedBytes:sum('rgbaBytes'),rgbaExactMipsBytes:sum('mipBytes'),channelAwareDecodedBytes:images.reduce((s,i)=>s+i.width*i.height*i.channels,0),geometry:{attributeLogicalBytes:logical(attrs),indexLogicalBytes:logical(indices),instanceTRSLogicalBytes:logical(instances),uniqueAccessorViewBytes:viewBytes(views(all)),uniqueAttributeViewBytes:viewBytes(views(attrs)),uniqueIndexViewBytes:viewBytes(views(indices)),uniqueInstanceViewBytes:viewBytes(views(instances)),instancedNodes,instanceCount,runtimeMatrixEstimateBytes:instanceCount*64,sparseAccessors:j.accessors.filter(a=>a.sparse).length},imageViewBytes:viewBytes(imageViews),largest:images.toSorted((a,b)=>b.rgbaBytes-a.rgbaBytes).slice(0,8),imagesDetail:images,metadataCounts:meta.counts,notes:['No decode/render benchmark; sharp reads embedded headers only.','Accessor/view bytes describe storage, not measured runtime allocation; sharing/copies vary.','RGBA + exact mip chain is an estimate, not measured iPhone GPU memory.']};
await fs.mkdir('.wrangler/mobile-phase-b',{recursive:true});await fs.writeFile('.wrangler/mobile-phase-b/resources.json',JSON.stringify(result,null,2));
assert.equal(hash(await fs.readFile('dist/current/model.glb')),result.sha256);
const {imagesDetail,...summary}=result;console.log(JSON.stringify(summary,null,2));
