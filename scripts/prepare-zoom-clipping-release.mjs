// Read-only live baseline is fetched separately. This builds an asset overlay,
// never a complete site and never invokes Git, Wrangler or a deployment API.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..');
const baseline=path.join(root,'.wrangler/clipping-rollout/live');
const out=path.join(root,'dist/desktop-zoom-clipping-release');
await mkdir(path.join(out,'payload'),{recursive:true});
const sha=b=>createHash('sha256').update(b).digest('hex');
const read=file=>readFile(path.join(root,file),'utf8');
const live=await readFile(path.join(baseline,'app.js'),'utf8');
const old='modelViewer.addEventListener("wheel", () => {\n  userNavigationStarted = true;\n}, { passive: true });';
if(!live.includes(old))throw new Error('Production wheel marker changed: review baseline first');
const app=live.replace(old,'window.addEventListener("wheel", (event) => {\n  if (event.composedPath().includes(modelViewer)) userNavigationStarted = true;\n}, { capture: true, passive: true });')+'\n// Desktop anchored dolly; native touch/pinch and explicit rollback remain available.\nif (new URLSearchParams(location.search).get("legacyZoom") !== "1") {\n  void import("./zoom-wheel.js");\n}\n';
let wheel=await read('zoom-prototype.js');
wheel=wheel.replace('sceneOf,normalizeWheel,anchoredStep,projectAnchor','sceneOf,normalizeWheel,anchoredStep,createZoomContext');
wheel=wheel.replace("const diagnostics=new URLSearchParams(location.search).get('zoomDebug')==='1';","const context=createZoomContext(viewer);");
wheel=wheel.replace('  const perf=window.__zoomPerf, started=perf?performance.now():0;\n','');
wheel=wheel.replace('bounds=window.__instancingCamera?.getBounds?.()','bounds=context.getBounds()');
wheel=wheel.replace('    const hit=perf?perf.prototypeHit(viewer,pointer.x,pointer.y,now):viewer.positionAndNormalFromPoint(pointer.x,pointer.y);','    const hit=viewer.positionAndNormalFromPoint(pointer.x,pointer.y);');
wheel=wheel.replace('const limits=window.__instancingCamera.getLimits(before.fov,nearOrthographic);','const limits=context.getLimits();');
wheel=wheel.split('\n').filter(line=>!line.includes('perf?')&&!line.includes('perf?.record')&&!line.includes('const anchorScreenBefore=')&&!line.includes('if(diagnostics)viewer.dispatchEvent')).join('\n');
if(/__zoomPerf|diagnostics|prototype-step|projectAnchor|__instancingCamera/.test(wheel))throw new Error('Unexpected diagnostic or local bridge dependency');
const context=await read('scripts/zoom-clipping-context.txt');
const interaction=(await read('zoom-interaction.js'))+'\n'+context;
const files={'app.js':app,'zoom-wheel.js':wheel,'zoom-interaction.js':interaction};
const manifest={kind:'viewer-only-asset-overlay',production:'https://app.tri-labs.com',standaloneSiteDeploy:false,files:[],preservedBaseline:[]};
for(const [name,body] of Object.entries(files)){
  await writeFile(path.join(out,'payload',name),body);
  manifest.files.push({path:name,bytes:Buffer.byteLength(body),sha256:sha(body),baselineSha256:name==='app.js'?sha(live):null});
}
for(const name of ['app.js','viewer.html','instancing-camera.js','viewer-quality.js','styles.css','sketch-controller.js','sketch-spatial-model.js','sketch.css','lighting-config.json','view.html','view-project.js']){
  const bytes=await readFile(path.join(baseline,name));manifest.preservedBaseline.push({path:name,sha256:sha(bytes)});
}
await writeFile(path.join(out,'manifest.json'),JSON.stringify(manifest,null,2));
console.log(JSON.stringify(manifest.files,null,2));
