import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const sha=b=>createHash('sha256').update(b).digest('hex');
const dir='dist/camera-clipping-release',base='.wrangler/clipping-release/baseline';
await mkdir(base,{recursive:true});await mkdir(dir+'/payload',{recursive:true});
// Record, but never write to, the existing zoom bundle.
async function tree(dir){const result={};for(const e of await readdir(dir,{withFileTypes:true})){const file=dir+'/'+e.name;if(e.isDirectory())Object.assign(result,await tree(file));else result[file]=sha(await readFile(file));}return result;}
const zoom=await tree('dist/desktop-zoom-release');await writeFile('.wrangler/clipping-release/zoom-before.json',JSON.stringify(zoom,null,2));
for(const file of ['app.js','instancing-camera.js','viewer.html','styles.css','viewer-quality.js','sketch-controller.js','sketch-spatial-model.js','sketch.css','lighting-config.json']){
  const r=await fetch('https://app.tri-labs.com/'+file,{signal:AbortSignal.timeout(15000)});if(r.status!==200)throw Error(file+' '+r.status);await writeFile(base+'/'+file,Buffer.from(await r.arrayBuffer()));
}
const local=await readFile('app.js','utf8');let app=await readFile(base+'/app.js','utf8');
function functionText(source,name){const start=source.indexOf('function '+name+'(');if(start<0)throw Error('Missing '+name);let depth=0;const brace=source.indexOf('{',source.indexOf(') {',start));for(let i=brace;i<source.length;i++){if(source[i]==='{')depth++;if(source[i]==='}'&&--depth===0)return source.slice(start,i+1);}throw Error('Unclosed '+name);}
// These exact functions are the previously proven bounds/clipping patch.
for(const name of ['applyNearOrthographicBounds','setViewMode','setPerspectiveFov','enterFaceView'])app=app.replace(functionText(app,name),functionText(local,name));
const start=local.indexOf('window.addEventListener("viewer-canonical-bounds"');const end=local.indexOf('\n});',start)+4;
if(start<0||end<4)throw Error('Missing canonical bounds event');
const marker='modelViewer.addEventListener("camera-change", updateAdaptiveZoomSensitivity);';app=app.replace(marker,marker+'\n'+local.slice(start,end));
if(/zoom-prototype|zoom-wheel|zoom-debug|zoom-performance|camera-debug/.test(app))throw Error('Unrelated diagnostic/zoom import');
const files={'app.js':app,'instancing-camera.js':await readFile('instancing-camera.js'),'camera-framing.js':await readFile('camera-framing.js')};
const manifest={kind:'camera-clipping-only-asset-overlay',standaloneSiteDeploy:false,pinnedModelViewer:'4.0.0',files:[],baseline:[]};
for(const [name,bytes] of Object.entries(files)){await writeFile(dir+'/payload/'+name,bytes);manifest.files.push({path:name,bytes:Buffer.byteLength(bytes),sha256:sha(bytes)});}
for(const name of await readdir(base))manifest.baseline.push({path:name,sha256:sha(await readFile(base+'/'+name))});
await writeFile(dir+'/manifest.json',JSON.stringify(manifest,null,2));console.log(manifest.files);
