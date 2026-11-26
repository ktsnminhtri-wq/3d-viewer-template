// Temporary audit only. Enabled explicitly by ?cameraDebug=1.
const viewer = document.querySelector("#modelViewer");
const panel = document.createElement("pre");
panel.style.cssText = "position:fixed;left:8px;top:8px;z-index:9999;max-width:96vw;max-height:60vh;overflow:auto;background:#111d;color:#cfe;padding:10px;font:11px monospace;pointer-events:none;white-space:pre-wrap";
panel.id="cameraDebugPanel";
panel.id="cameraDebugPanel";
document.body.append(panel);
let metadata = null;
let contextLost = false;
const records = [];
const vector = value => value ? {x:value.x,y:value.y,z:value.z} : null;
function internal(description) {
  let object=viewer;
  while(object){for(const key of Object.getOwnPropertySymbols(object)) if(key.description === description) return viewer[key];object=Object.getPrototypeOf(object);}
  return null;
}
const sceneOf=()=>internal("scene");
function snapshot(label = "live") {
  const scene=sceneOf();const camera=scene?.camera;
  const rect=viewer.getBoundingClientRect();
  const hit=viewer.loaded ? viewer.positionAndNormalFromPoint(rect.left+rect.width/2,rect.top+rect.height/2) : null;
  const target=viewer.getCameraTarget?.();const orbit=viewer.getCameraOrbit?.();
  const hitDistance=hit&&target&&orbit ? Math.hypot(hit.position.x-target.x-orbit.radius*Math.sin(orbit.phi)*Math.sin(orbit.theta),hit.position.y-target.y-orbit.radius*Math.cos(orbit.phi),hit.position.z-target.z-orbit.radius*Math.sin(orbit.phi)*Math.cos(orbit.theta)) : null;
  const meshes=[];
  scene?.model?.traverse(object=>{if(object.isMesh)meshes.push({visible:object.visible,frustumCulled:object.frustumCulled,instanced:!!object.isInstancedMesh,opacity:object.material?.opacity});});
  contextLost ||= internal("renderer")?.threeRenderer?.getContext()?.isContextLost() ?? false;
  return {boundsSource:window.__instancingCamera?.getBounds?.()?.source,canonicalBounds:window.__instancingCamera?.getBounds?.(),adapter:window.__instancingCamera?.getDebug?.(),label,mode:window.__viewerViewMode?.getState?.().viewMode,target:vector(target),orbit:orbit?{theta:orbit.theta,phi:orbit.phi,radius:orbit.radius}:null,distance:orbit?.radius,fov:viewer.getFieldOfView?.(),dimensions:vector(viewer.getDimensions?.()),center:vector(viewer.getBoundingBoxCenter?.()),metadata:metadata?{size:metadata.bounds.size,center:metadata.bounds.center,diagonal:Math.hypot(...metadata.bounds.size),cameraTarget:metadata.bounds.cameraTarget}:null,hit:!!hit,hitPosition:vector(hit?.position),hitDistance,loaded:viewer.loaded,visible:viewer.modelIsVisible,near:camera?.near,far:camera?.far,sceneRadius:scene?.boundingSphere?.radius,scale:vector(scene?.model?.scale),modelVisible:scene?.model?.visible,meshCount:meshes.length,hiddenMeshes:meshes.filter(m=>!m.visible).length,instancedMeshes:meshes.filter(m=>m.instanced).length,contextLost,css:{opacity:getComputedStyle(viewer).opacity,visibility:getComputedStyle(viewer).visibility},framing:window.__instancingCamera?.getFraming?.()};
}
window.__cameraDebug={snapshot,records,record(label){const value=snapshot(label);records.push(value);console.info("CAMERA AUDIT",value);return value;},scene:sceneOf};
viewer.addEventListener("webglcontextlost",()=>{contextLost=true;},true);
for(const id of ["isoButton","perspectiveButton","resetButton"]){document.querySelector(`#${id}`)?.addEventListener("click",()=>{window.__cameraDebug.record(`before:${id}`);setTimeout(()=>window.__cameraDebug.record(`after:${id}`),1000);},true);}
try {const url=new URL(viewer.src,document.baseURI);metadata=await (await fetch(new URL("./metadata.json",url))).json();} catch {}
setInterval(()=>{try{panel.textContent=JSON.stringify(snapshot(),null,2);}catch(error){panel.textContent=error.message;}},500);
