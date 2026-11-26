// Narrow, read-only bridge for the pinned model-viewer camera. No clipping writes.
export function sceneOf(viewer) {
  for(let object=viewer;object;object=Object.getPrototypeOf(object)) {
    for(const key of Object.getOwnPropertySymbols(object)) if(key.description==='scene') return viewer[key];
  }
  return null;
}
export function projectAnchor(viewer, point) {
  const scene=sceneOf(viewer), rect=viewer.getBoundingClientRect();
  if(!scene?.camera || !scene?.target || !point) return null;
  scene.camera.updateMatrixWorld(); scene.target.updateMatrixWorld();
  const v=scene.camera.position.clone().set(point.x,point.y,point.z);
  v.applyMatrix4(scene.target.matrixWorld).project(scene.camera);
  return Number.isFinite(v.x+v.y+v.z)?{x:rect.left+(v.x+1)*rect.width/2,y:rect.top+(1-v.y)*rect.height/2}:null;
}
export function normalizeWheel(event, height) {
  return event.deltaY*(event.deltaMode===1?18:event.deltaMode===2?height:1);
}
export function anchoredStep({target,anchor,radius,delta,diagonal,minRadius,maxRadius,distance,iso}) {
  if(!target||!anchor||![radius,delta,diagonal,minRadius,maxRadius,distance,target.x,target.y,target.z,anchor.x,anchor.y,anchor.z].every(Number.isFinite)||diagonal<=0||radius<=0||distance<0||minRadius<=0||maxRadius<minRadius||radius<minRadius||radius>maxRadius) return null;
  // Relative exponential dolly: displacement naturally shrinks near the surface.
  const requested=Math.exp(Math.max(-.10,Math.min(.10,delta*.0012)));
  const gap=diagonal*.002;
  // If already inside the safety gap, reject further approach rather than jump out.
  let scale=Math.max(requested,minRadius/radius,distance>0?Math.min(1,gap/distance):1);
  scale=Math.min(scale,maxRadius/radius);
  if(!iso) scale=Math.max(1-diagonal*.2/Math.max(distance,diagonal*.002),Math.min(1+diagonal*.2/Math.max(distance,diagonal*.002),scale));
  const shift=Math.hypot(anchor.x-target.x,anchor.y-target.y,anchor.z-target.z)*Math.abs(1-scale);
  if(shift>diagonal*.08) scale=1+Math.sign(scale-1)*Math.abs(scale-1)*diagonal*.08/shift;
  if(!Number.isFinite(scale)||scale<=0) return null;
  return {radius:radius*scale,target:{x:anchor.x+(target.x-anchor.x)*scale,y:anchor.y+(target.y-anchor.y)*scale,z:anchor.z+(target.z-anchor.z)*scale},scale};
}

// Read-only compatibility with the currently deployed model-viewer 4.0.0.
// Uses existing controls limits; never writes framing, clipping, target or FOV.
export function createZoomContext(viewer) {
  let diagonal=null,revision=0;
  async function refresh(){
    const current=++revision;diagonal=null;
    const model=new URL(viewer.src||viewer.dataset.defaultModel||'./model.glb',document.baseURI);
    const metadata=new URL('./metadata.json',model);
    const version=new URLSearchParams(location.search).get('v');if(version)metadata.searchParams.set('v',version);
    try{
      const response=await fetch(metadata,{signal:AbortSignal.timeout(10000)});
      const data=response.ok?await response.json():null;
      const size=data?.bounds?.size;
      if(current===revision&&[2,3].includes(data?.schemaVersion)&&data?.validation?.passed===true&&Array.isArray(size)&&size.length===3&&size.every(n=>Number.isFinite(n)&&n>=0)){
        const value=Math.hypot(...size);if(value>0)diagonal=value;
      }
    }catch{}
  }
  void refresh();
  new MutationObserver(records=>{if(records.some(r=>r.attributeName==='src'))void refresh();}).observe(viewer,{attributes:true,attributeFilter:['src']});
  return {
    getBounds(){
      const canonical=window.__instancingCamera?.getBounds?.();
      if(canonical?.diagonal>0)return canonical;
      if(diagonal>0)return {diagonal};
      const framing=window.__instancingCamera?.getFraming?.();
      // Clipping production framing is calculated at 35 degrees. It gives
      // a safe diagonal while its metadata/our read is still settling.
      if(framing?.radius>0)return {diagonal:2*framing.radius*Math.sin(35*Math.PI/360)};
      const dims=viewer.getDimensions();const value=Math.hypot(dims.x,dims.y,dims.z);
      return value>0&&Number.isFinite(value)?{diagonal:value}:null;
    },
    getLimits(){
      let controls;
      for(let object=viewer;object;object=Object.getPrototypeOf(object))for(const key of Object.getOwnPropertySymbols(object))if(key.description==='controls')controls=viewer[key];
      const options=controls?.options;
      if(!options||!Number.isFinite(options.minimumRadius)||!Number.isFinite(options.maximumRadius)||options.maximumRadius<=0)return null;
      const minRadius=Math.max(options.minimumRadius,1e-6);
      return options.maximumRadius>=minRadius?{minRadius,maxRadius:options.maximumRadius}:null;
    }
  };
}
