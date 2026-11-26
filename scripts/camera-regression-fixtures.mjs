import {mkdir,writeFile} from 'node:fs/promises';import {analyzeGLB} from './glb-utils.mjs';
import {runKhronosValidation} from './validate-model.mjs';
for(const [name,file] of [['5towers','experimental/large-model-viewer/artifact/instanced.glb'],['school','D:/GLB-TEST/school.glb'],['small','model.glb']]){
 const a=await analyzeGLB(file);if(!a.bounds.valid||a.invalidNumericValues)throw new Error('Invalid regression source');
 await runKhronosValidation(file);
 await mkdir(`experimental/camera-audit/${name}`,{recursive:true});
 await writeFile(`experimental/camera-audit/${name}/metadata.json`,JSON.stringify({schemaVersion:3,validation:{passed:true},bounds:a.bounds},null,2));
 console.log(name,a.bounds.diagonal);
}
