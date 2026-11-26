import {sceneOf,normalizeWheel,anchoredStep,createZoomContext} from './zoom-interaction.js';
const viewer=document.querySelector('#modelViewer');
const context=createZoomContext(viewer);
let gesture=null;
let expectedAttributes=null;
const invalidate=()=>{gesture=null;expectedAttributes=null;};
const attributes=()=>['camera-target','camera-orbit','field-of-view','src'].map(name=>viewer.getAttribute(name));
// Observe commanded state, not interpolated camera-change events: our own
// damping must not discard the anchor. External presets/target edits do.
new MutationObserver(()=>{
  if(expectedAttributes&&attributes().some((value,i)=>value!==expectedAttributes[i]))invalidate();
}).observe(viewer,{attributes:true,attributeFilter:['camera-target','camera-orbit','field-of-view','src']});
const vector=v=>({x:v.x,y:v.y,z:v.z});
function state() { return {target:vector(viewer.getCameraTarget()),radius:viewer.getCameraOrbit().radius,fov:viewer.getFieldOfView()}; }
window.addEventListener('wheel',event=>{
  if(!event.composedPath().includes(viewer)||!viewer.loaded) return;
  // Browser/trackpad pinch commonly arrives as ctrl+wheel. Leave it native.
  if(event.ctrlKey){invalidate();return;}
  const mode=window.__viewerViewMode?.getState?.().viewMode;
  const nearOrthographic=mode==='iso'||mode==='face';
  // A rejected/clamped step must not fall through to native lens zoom.
  event.preventDefault();event.stopImmediatePropagation();
  const scene=sceneOf(viewer), bounds=context.getBounds();
  if(!scene?.camera||!bounds)return;
  const now=performance.now(), pointer={x:event.clientX,y:event.clientY};
  if(expectedAttributes&&attributes().some((value,i)=>value!==expectedAttributes[i]))invalidate();
  const before=state(),orbit=viewer.getCameraOrbit();
  if(!gesture||now-gesture.time>300||gesture.mode!==mode||Math.hypot(pointer.x-gesture.pointer.x,pointer.y-gesture.pointer.y)>6) {
    const hit=viewer.positionAndNormalFromPoint(pointer.x,pointer.y);
    gesture={time:now,mode,pointer,anchor:hit?vector(hit.position):before.target,hit:!!hit,goal:before,theta:orbit.theta,phi:orbit.phi};
  }
  scene.camera.updateMatrixWorld();scene.target.updateMatrixWorld();
  const eye=scene.camera.position.clone();scene.camera.getWorldPosition(eye);scene.target.worldToLocal(eye);
  // Apply guards to the queued goal, not the still-interpolating rendered camera.
  const ratio=gesture.goal.radius/before.radius;
  eye.set(gesture.goal.target.x+(eye.x-before.target.x)*ratio,gesture.goal.target.y+(eye.y-before.target.y)*ratio,gesture.goal.target.z+(eye.z-before.target.z)*ratio);
  const distance=eye.distanceTo(eye.clone().set(gesture.anchor.x,gesture.anchor.y,gesture.anchor.z));
  const limits=context.getLimits();
  if(!limits)return;
  const delta=normalizeWheel(event,viewer.clientHeight);
  const next=anchoredStep({target:gesture.goal.target,anchor:gesture.anchor,radius:gesture.goal.radius,delta,diagonal:bounds.diagonal,minRadius:limits.minRadius,maxRadius:limits.maxRadius,distance,iso:nearOrthographic});
  if(!next)return;
  viewer.cameraTarget=`${next.target.x}m ${next.target.y}m ${next.target.z}m`;
  viewer.cameraOrbit=`${gesture.theta}rad ${gesture.phi}rad ${next.radius}m`;
  gesture.goal={...next,fov:before.fov};expectedAttributes=attributes();
  // Hit-test and synchronous debug work are activity, not inactivity.
  gesture.time=performance.now();
},{capture:true,passive:false});
for(const name of ['pointerdown','keydown','load'])viewer.addEventListener(name,invalidate);
viewer.addEventListener('pointermove',event=>{
  if(gesture&&Math.hypot(event.clientX-gesture.pointer.x,event.clientY-gesture.pointer.y)>6)invalidate();
},{passive:true});
for(const id of ['isoButton','perspectiveButton','resetButton'])document.querySelector('#'+id)?.addEventListener('click',invalidate);
window.addEventListener('viewer-view-mode-change',invalidate);
