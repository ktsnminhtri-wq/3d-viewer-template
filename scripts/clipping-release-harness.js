// Test-only bounded UI harness, never shipped. No new navigation implementation.
const viewer=document.querySelector('#modelViewer'),query=new URLSearchParams(location.search);
const fixture=query.get('model').split('/')[2],build=query.get('baseline')==='1'?'baseline':'candidate';
const panel=document.createElement('section');panel.style.cssText='position:fixed;right:8px;top:8px;z-index:10000;background:#111e;color:white;padding:10px;font:12px monospace';
panel.innerHTML='<button id="clipRun">Run clipping matrix</button><pre id="clipStatus">Ready</pre>';document.body.append(panel);
const status=panel.querySelector('pre'),button=panel.querySelector('button');
const settle=ms=>new Promise(r=>setTimeout(r,ms));
function internal(description){for(let o=viewer;o;o=Object.getPrototypeOf(o))for(const k of Object.getOwnPropertySymbols(o))if(k.description===description)return viewer[k];}
const metadata=await(await fetch(new URL('./metadata.json',new URL(query.get('model'),document.baseURI)))).json();const diagonal=Math.hypot(...metadata.bounds.size);
const records=[];
let renderedClip=null,probeInstalled=false;
function installRenderProbe(){
  if(probeInstalled)return;probeInstalled=true;
  const scene=internal('scene'),previous=scene.onBeforeRender;
  scene.onBeforeRender=function(renderer,currentScene,camera,...rest){previous.call(this,renderer,currentScene,camera,...rest);if(camera===scene.camera)renderedClip={near:camera.near,far:camera.far,projection:camera.projectionMatrix.clone()};};
}
function snapshot(label){
  const scene=internal('scene'),camera=scene.camera,orbit=viewer.getCameraOrbit(),target=viewer.getCameraTarget(),rect=viewer.getBoundingClientRect();let hit=null,hitPixel=null;
  for(const [x,y] of [[.5,.5],[.45,.55],[.6,.55],[.4,.45],[.7,.5],[.3,.5]]){hit=viewer.positionAndNormalFromPoint(rect.left+rect.width*x,rect.top+rect.height*y);if(hit){hitPixel=[x,y];break;}}
  camera.updateMatrixWorld();scene.target.updateMatrixWorld();
  const point=hit?camera.position.clone().set(hit.position.x,hit.position.y,hit.position.z).applyMatrix4(scene.target.matrixWorld):null;
  // Controls can restore their near/far after a frame. Rasterization uses the
  // projection captured after the proven onBeforeRender hook, not idle values.
  const renderCamera=camera.clone();if(renderedClip)renderCamera.projectionMatrix.copy(renderedClip.projection);
  const depth=point?point.clone().project(renderCamera).z:null;
  const center=camera.position.clone().set(...metadata.bounds.center).applyMatrix4(scene.target.matrixWorld),eye=center.clone();camera.getWorldPosition(eye);
  const distance=eye.distanceTo(center),epsilon=Math.max(diagonal*1e-4,1e-6),extent=diagonal*.55;
  const record={label,mode:window.__viewerViewMode.getState().viewMode,target:{...target},orbit:{radius:orbit.radius,theta:orbit.theta,phi:orbit.phi},fov:viewer.getFieldOfView(),declaredFov:viewer.fieldOfView,near:renderedClip?.near??camera.near,far:renderedClip?.far??camera.far,idleClip:{near:camera.near,far:camera.far},hit:!!hit,hitPosition:hit?{...hit.position}:null,hitPixel,depth,diagonal,distance,expectedClip:{near:Math.max(epsilon,distance-extent),far:Math.max(2*epsilon,distance+extent)},bounds:window.__instancingCamera?.getBounds?.(),adapter:window.__instancingCamera?.getDebug?.().status,limits:window.__instancingCamera?.getLimits?.(viewer.getFieldOfView(),window.__viewerViewMode.getState().viewMode!=='perspective'),scale:{...scene.model.scale},contextLost:internal('renderer').threeRenderer.getContext().isContextLost()};records.push(record);status.textContent=label+'\n'+JSON.stringify({mode:record.mode,radius:orbit.radius,near:record.near,far:record.far,hit:record.hit,depth},null,2);return record;
}
async function capture(label){internal('scene').queueRender();await settle(250);return snapshot(label);}
async function action(id,label){document.querySelector('#'+id).click();viewer.jumpCameraToGoal();await settle(650);return capture(label);}
async function radius(value,label){const o=viewer.getCameraOrbit();viewer.cameraOrbit=`${o.theta}rad ${o.phi}rad ${value}m`;viewer.jumpCameraToGoal();await settle(650);return capture(label);}
button.addEventListener('click',async()=>{
  if(!viewer.loaded)return;button.disabled=true;records.length=0;
  try{
    await settle(800);installRenderProbe();await capture('initial');await action('resetButton','reset');await action('isoButton','iso');await radius(diagonal,'iso-close');
    await action('perspectiveButton','iso-to-perspective');await radius(diagonal*.6,'perspective-close');await action('isoButton','perspective-to-iso');await action('resetButton','reset-from-iso');
    const rect=viewer.getBoundingClientRect(),input=internal('input');input.dispatchEvent(new MouseEvent('dblclick',{clientX:rect.left+rect.width/2,clientY:rect.top+rect.height/2,bubbles:true,composed:true}));viewer.jumpCameraToGoal();await settle(700);await capture('face');await action('resetButton','face-reset');
    const response=await fetch('./clipping-report',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({fixture,build,metadata:metadata.bounds,viewport:{width:innerWidth,height:innerHeight},records})});if(!response.ok)throw Error('Report failed');status.textContent='DONE '+build+'/'+fixture+' — '+records.length+' states saved';
  }catch(e){status.textContent='ERROR '+e.message;}finally{button.disabled=false;}
});
