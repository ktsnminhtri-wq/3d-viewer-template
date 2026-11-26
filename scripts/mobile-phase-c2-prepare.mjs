import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import sharp from 'sharp';
import validator from 'gltf-validator';
const root='.wrangler/mobile-phase-c2',site='.wrangler/mobile-phase-a',sha=b=>createHash('sha256').update(b).digest('hex');
await fs.mkdir(root,{recursive:true});
const original=await fs.readFile(site+'/site/shared/heavy/dist/current/model.glb');
assert.equal(sha(original),'4105a14da4aa3d6e5df07e1cec3d735df102b823f3116f11fde5783b8128860d');
const jsonLength=original.readUInt32LE(12),binStart=28+jsonLength;
const source=JSON.parse(original.subarray(20,20+jsonLength)),j=structuredClone(source);
const imageViews=new Set(j.images.map(i=>i.bufferView));
for(const a of j.accessors)assert.ok(!imageViews.has(a.bufferView),'image view shared with accessor');
const replacements={};
for(const mime of ['image/webp','image/jpeg']) {
 const image=sharp({create:{width:4,height:4,channels:4,background:{r:128,g:128,b:128,alpha:1}}});
 replacements[mime]=await (mime==='image/webp'?image.webp({lossless:true}):image.jpeg({quality:100})).toBuffer();
}
const parts=[];let offset=0;const viewHashes=[];
for(const [index,view] of j.bufferViews.entries()) {
 const image=j.images.find(i=>i.bufferView===index);
 const data=image?replacements[image.mimeType]:original.subarray(binStart+(view.byteOffset||0),binStart+(view.byteOffset||0)+view.byteLength);
 assert.ok(data);view.byteOffset=offset;view.byteLength=data.length;parts.push(data);offset+=data.length;
 const padding=(4-offset%4)%4;if(padding){parts.push(Buffer.alloc(padding));offset+=padding;}
 if(!image)viewHashes.push({index,sha256:sha(data),bytes:data.length});
}
j.buffers[0].byteLength=offset;
let json=Buffer.from(JSON.stringify(j));const jp=(4-json.length%4)%4;json=Buffer.concat([json,Buffer.alloc(jp,0x20)]);
const bin=Buffer.concat(parts),header=Buffer.alloc(20);header.writeUInt32LE(0x46546c67,0);header.writeUInt32LE(2,4);header.writeUInt32LE(28+json.length+bin.length,8);header.writeUInt32LE(json.length,12);header.writeUInt32LE(0x4e4f534a,16);
const bh=Buffer.alloc(8);bh.writeUInt32LE(bin.length,0);bh.writeUInt32LE(0x004e4942,4);
const output=Buffer.concat([header,json,bh,bin]);
const invariantKeys=['accessors','meshes','nodes','scenes','scene','materials','textures','samplers','extensionsUsed','extensionsRequired','images'];
for(const key of invariantKeys)assert.deepEqual(j[key],source[key],key);
const normalized=structuredClone(j);normalized.bufferViews=source.bufferViews;normalized.buffers=source.buffers;assert.deepEqual(normalized,source,'all JSON except physical buffer layout identical');
for(const v of viewHashes){const view=j.bufferViews[v.index];assert.equal(sha(output.subarray(28+json.length+view.byteOffset,28+json.length+view.byteOffset+view.byteLength)),v.sha256);}
const reports=[];
for(const [name,bytes] of [['original',original],['experiment',output]]) {
 const report=await validator.validateBytes(new Uint8Array(bytes),{uri:name+'.glb',maxIssues:10000});
 await fs.writeFile(root+'/'+name+'-validation.json',JSON.stringify(report,null,2));
 reports.push({name,errors:report.issues.numErrors,warnings:report.issues.numWarnings,messages:report.issues.messages});
 assert.equal(report.issues.numErrors,0,name+' validator errors');
}
const meta=JSON.parse(await fs.readFile(site+'/site/shared/heavy/dist/current/metadata.json'));
meta.output={...meta.output,sizeBytes:output.length,sha256:sha(output)};
meta.diagnostic={textureReplacement:'4x4 opaque neutral, original MIME retained',originalSHA256:sha(original),qualitySignalsRetainedFromOriginal:true};
const metadata=Buffer.from(JSON.stringify(meta,null,2));
const manifest=JSON.parse(await fs.readFile(site+'/manifest.json'));await fs.writeFile(root+'/previous-manifest.json',JSON.stringify(manifest,null,2));
const folder='/shared/heavy-tiny/dist/current/';await fs.mkdir(site+'/site'+folder,{recursive:true});
for(const [name,bytes] of [['model.glb',output],['metadata.json',metadata]]){await fs.writeFile(site+'/site'+folder+name,bytes);manifest.records.push({route:folder+name,bytes:bytes.length,sha256:sha(bytes)});}
await fs.writeFile(site+'/manifest.json',JSON.stringify(manifest,null,2));
const result={originalBytes:original.length,experimentBytes:output.length,originalSHA256:sha(original),experimentSHA256:sha(output),textureCount:j.textures.length,images:j.images.length,dimensions:'4x4 each',decodedRGBABytes:j.images.length*4*4*4,mipRGBABytes:j.images.length*(16+4+1)*4,invariantKeys,nonImageViews:viewHashes.length,viewHashes,validation:reports.map(({messages,...r})=>r),metadataBoundsIdentical:JSON.stringify(meta.bounds)===JSON.stringify(JSON.parse(await fs.readFile(site+'/site/shared/heavy/dist/current/metadata.json')).bounds),notes:['All non-image buffer payloads byte identical; only buffer offsets/lengths changed.','Appearance and alpha content intentionally neutralized. Encoded/download footprint changes too.','Original quality/count/texture metadata signals retained to hold runtime profile constant; diagnostic memory is in this report, not original texture metadata.']};
await fs.writeFile(root+'/report.json',JSON.stringify(result,null,2));assert.equal(sha(await fs.readFile('dist/current/model.glb')),sha(original));
const {viewHashes:_,...summary}=result;console.log(JSON.stringify(summary,null,2));
