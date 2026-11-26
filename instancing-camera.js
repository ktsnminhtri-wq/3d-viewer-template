(async function initializeCanonicalModelFraming() {
  const viewer=document.querySelector('#modelViewer');if(!viewer)return;
  const {canonicalBounds,orbitLimits,clippingPlanes}=await import('./camera-framing.js');
  let framing=null,active=null,rawBounds=null,status='waiting';
  function internal(description){let object=viewer;while(object){for(const key of Object.getOwnPropertySymbols(object))if(key.description===description)return viewer[key];object=Object.getPrototypeOf(object);}return null;}
  Object.defineProperty(window,'__instancingCamera',{configurable:true,value:Object.freeze({
    getFraming:()=>framing?{...framing,center:[...framing.center],size:[...framing.size]}:null,
    getBounds:()=>active?{...active,center:[...active.center],size:[...active.size]}:null,
    getLimits:(fov,iso)=>active?orbitLimits(active,fov,iso):null,
    effectiveFov:(fov)=>2*Math.atan(Math.tan(fov*Math.PI/360)*Math.max(1,viewer.clientHeight/viewer.clientWidth))*180/Math.PI,
    getDebug:()=>({status,source:active?.source,rawBounds}),
  })});
  const search=new URLSearchParams(location.search);
  const modelURL=new URL(search.get('model')||viewer.dataset.defaultModel||'./model.glb',document.baseURI);
  const reportURL=new URL('./metadata.json',modelURL);if(search.get('v'))reportURL.searchParams.set('v',search.get('v'));
  const report=fetch(reportURL,{signal:AbortSignal.timeout(10000)}).then(r=>r.ok?r.json():null).then(canonicalBounds).catch(()=>null);
  await customElements.whenDefined('model-viewer');
  if(!viewer.loaded)await new Promise(resolve=>viewer.addEventListener('load',resolve,{once:true}));
  const metadataBounds=await report;
  if(!metadataBounds)console.warn('Camera metadata unavailable or invalid; falling back to model-viewer bounds. Instanced models require validated metadata.');
  const dimensions=viewer.getDimensions(),center=viewer.getBoundingBoxCenter();
  rawBounds={size:[dimensions.x,dimensions.y,dimensions.z],center:[center.x,center.y,center.z]};
  active=metadataBounds||{...rawBounds,diagonal:Math.hypot(...rawBounds.size),source:'model-viewer'};
  if(!(active.diagonal>0&&Number.isFinite(active.diagonal))){status='invalid-bounds';active=null;return;}
  const limits=orbitLimits(active,35,false);framing={...active,radius:limits.fitRadius,...limits};
  const scene=internal('scene');
  // Narrow bridge for pinned model-viewer 4.0.0; no public clipping setter.
  if(!scene?.camera?.isPerspectiveCamera||!scene.target?.matrixWorld||typeof scene.onBeforeRender!=='function'){
    status='unsupported-model-viewer-internals';console.error('Camera adapter requires model-viewer 4.0.0.');return;
  }
  const previous=scene.onBeforeRender;
  // Sphere-based framing has a canonical aspect of 1, also on portrait screens.
  scene.idealAspect=1;
  const point=scene.camera.position.clone(),eye=point.clone();
  function applyClipping(camera=scene.camera){
    if(camera!==scene.camera)return;
    point.set(...active.center).applyMatrix4(scene.target.matrixWorld);
    camera.getWorldPosition(eye);
    const clip=clippingPlanes(active.diagonal,eye.distanceTo(point));
    if(camera.near!==clip.near||camera.far!==clip.far){camera.near=clip.near;camera.far=clip.far;camera.updateProjectionMatrix();}
    const target=viewer.getCameraTarget();
    scene.boundingSphere.center.copy(scene.getTarget());
    scene.boundingSphere.radius=active.diagonal/2+Math.hypot(target.x-active.center[0],target.y-active.center[1],target.z-active.center[2]);
  }
  scene.onBeforeRender=function(renderer,currentScene,camera,...rest){previous.call(this,renderer,currentScene,camera,...rest);applyClipping(camera);};
  status='active';
  viewer.cameraTarget=active.center.map(v=>v+'m').join(' ');
  viewer.minCameraOrbit='auto auto '+limits.minRadius+'m';
  viewer.maxCameraOrbit='auto auto '+limits.maxRadius+'m';
  viewer.cameraOrbit='0deg 75deg '+limits.fitRadius+'m';
  viewer.jumpCameraToGoal();
  window.dispatchEvent(new CustomEvent('viewer-canonical-bounds',{detail:active}));
})();
