// Measurement-only harness. Never imported without localhost + zoomPerf=1.
import {sceneOf,projectAnchor} from './zoom-interaction.js';
const viewer=document.querySelector('#modelViewer');
const query=new URLSearchParams(location.search);
const nativeRAF=window.requestAnimationFrame.bind(window);
function inputElement(){
  for(let obj=viewer;obj;obj=Object.getPrototypeOf(obj))for(const key of Object.getOwnPropertySymbols(obj))if(key.description==='input')return viewer[key];
  return viewer;
}
let active=null,source='other',running=false,hitCache=null,measuredAnchor=null;
const results=[];
const stats=a=>{const sorted=[...a].sort((x,y)=>x-y);return {n:a.length,avg:a.length?a.reduce((x,y)=>x+y,0)/a.length:0,p95:sorted[Math.max(0,Math.ceil(sorted.length*.95)-1)]||0,max:sorted.at(-1)||0};};
function record(name,ms){if(active)(active.samples[name]??=[]).push(ms);}
const sink={record,get source(){return source;},set source(v){source=v;},prototypeHit(element,x,y,now){
  const policy=query.get('zoomPerfRaycast')||'current';
  // Experiment: a logical, scripted wheel burst lasts the whole phase even if
  // a slow handler delays delivery beyond the production 300ms timeout.
  const fresh=!hitCache||(policy==='30hz'&&now-hitCache.at>=1000/30)||policy==='current';
  if(fresh){source='prototype';const value=element.positionAndNormalFromPoint(x,y);source='other';hitCache={value,at:now,lastRequest:now};}
  else hitCache.lastRequest=now;
  if(!measuredAnchor&&hitCache.value){measuredAnchor={...hitCache.value.position};}
  return hitCache.value;
}};
window.__zoomPerf=sink;
const originalHit=viewer.positionAndNormalFromPoint;
viewer.positionAndNormalFromPoint=function(...args){
  const start=performance.now(),value=originalHit.apply(this,args);
  record('hit.'+source+'.'+(value?'yes':'no'),performance.now()-start);return value;
};
viewer.addEventListener('camera-change',()=>{if(active)active.cameraEvents++;});
window.requestAnimationFrame=function(callback){return nativeRAF(time=>{
  const start=performance.now();try{return callback(time);}finally{record('raf.callback',performance.now()-start);}
});};
let rendererPatched=false,rendererEnvironment=null;
function installRendererProbe(){
  if(rendererPatched)return;
  let renderer;
  for(let obj=viewer;obj;obj=Object.getPrototypeOf(obj))for(const key of Object.getOwnPropertySymbols(obj))if(key.description==='renderer')renderer=viewer[key];
  if(!renderer?.threeRenderer)return;
  const original=renderer.threeRenderer.render;
  renderer.threeRenderer.render=function(...args){const start=performance.now();try{return original.apply(this,args);}finally{record('render.cpu',performance.now()-start);if(active){record('render.drawCalls',this.info.render.calls);record('render.triangles',this.info.render.triangles);}}};
  const gl=renderer.threeRenderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
  rendererEnvironment={renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),vendor:ext?gl.getParameter(ext.UNMASKED_VENDOR_WEBGL):gl.getParameter(gl.VENDOR)};
  rendererPatched=true;
}
const observer=new PerformanceObserver(list=>{if(active)for(const item of list.getEntries())record('longtask',item.duration);});
try{observer.observe({type:'longtask',buffered:false});}catch{}
const panel=document.createElement('section');panel.id='zoomPerfPanel';
panel.style.cssText='position:fixed;right:8px;top:8px;z-index:10000;background:#111e;color:#eee;padding:8px;width:310px;font:11px monospace;max-height:44vh;overflow:auto';
panel.innerHTML='<button id="zoomPerfRun">Run 3 repetitions</button> <button id="zoomPerfProbe">Single wheel + burst probes</button><button id="zoomPerfRegression">Anchor regression</button><pre id="zoomPerfStatus">Ready: bounded measurement, no optimization.</pre><pre id="zoomPerfResults"></pre>';
document.body.append(panel);
if(query.get('zoomPromotion')==='1')panel.querySelector('#zoomPerfRun').textContent='Run lightweight benchmark';
const status=panel.querySelector('#zoomPerfStatus'),output=panel.querySelector('#zoomPerfResults');
const wheel=(x,y,delta)=>{
  const start=performance.now();
  inputElement().dispatchEvent(new WheelEvent('wheel',{clientX:x,clientY:y,deltaY:delta,deltaMode:0,bubbles:true,composed:true,cancelable:true}));
  record('wheel.dispatch',performance.now()-start);
};
const settle=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function reset(){document.querySelector('#resetButton').click();hitCache=null;measuredAnchor=null;await settle(1000);}
function cameraState(){const scene=sceneOf(viewer),orbit=viewer.getCameraOrbit();return {mode:window.__viewerViewMode.getState().viewMode,target:{...viewer.getCameraTarget()},radius:orbit.radius,theta:orbit.theta,phi:orbit.phi,fov:viewer.getFieldOfView(),near:scene.camera.near,far:scene.camera.far};}
function projectedDepth(anchor){const scene=sceneOf(viewer);scene.camera.updateMatrixWorld();scene.target.updateMatrixWorld();return scene.camera.position.clone().set(anchor.x,anchor.y,anchor.z).applyMatrix4(scene.target.matrixWorld).project(scene.camera).z;}
async function phase(name,ms,drive,hz=30){
  const scene=sceneOf(viewer),startRender=scene?.renderCount||0;
  active={name,samples:{},cameraEvents:0,wheels:0,inputs:0};
  const data=active;
  const start=performance.now();let previous=start,inputAt=-Infinity;
  await new Promise(resolve=>{
    const tick=now=>{
      if(now-start>=ms){resolve();return;}
      record('frame.interval',now-previous);previous=now;
      if(drive&&now-inputAt>=1000/hz){drive(now-start,data);inputAt=now;data.inputs++;}
      nativeRAF(tick);
    };nativeRAF(tick);
  });
  const elapsed=performance.now()-start;active=null;
  const intervals=data.samples['frame.interval']||[];
  const report={name,visibility:document.visibilityState,elapsedMs:elapsed,inputs:data.inputs,wheels:data.wheels,cameraEvents:data.cameraEvents,renders:(scene?.renderCount||0)-startRender,over33ms:intervals.filter(n=>n>33.4).length,over50ms:intervals.filter(n=>n>50).length,metrics:Object.fromEntries(Object.entries(data.samples).map(([key,values])=>[key,stats(values)]))};
  return report;
}
async function run(probes=false){
  if(running||!viewer.loaded)return;running=true;installRendererProbe();results.length=0;output.textContent='';
  for(const button of panel.querySelectorAll('button'))button.disabled=true;
  try{
    if(probes==='regression'){
      const heavy=query.get('model')?.includes('dist/current');
      const cases=heavy?[['facade',580,400],['detail',450,400],['tower',900,410],['background',1250,250],['edge',1210,300]]:[['facade',520,380],['detail',503,355],['tower',880,350],['background',1250,250],['edge',1210,300]];
      for(const mode of query.get('zoomCase')==='iso-tower'?['iso']:['perspective','iso'])for(const [name,cx,cy] of cases.filter(item=>query.get('zoomCase')!=='iso-tower'||item[0]==='tower')){
        const [x,y]=mode==='iso'&&name==='tower'&&!heavy?[650,350]:[cx,cy];
        await reset();document.querySelector('#'+mode+'Button').click();await settle(1000);
        status.textContent=`Anchor regression ${mode}/${name}`;
        const before=cameraState();let sent=false,reference=null;
        const result=await phase(mode+'-'+name,2500,(_t,d)=>{if(!sent){wheel(x,y,-72);d.wheels++;sent=true;reference=measuredAnchor?{x,y}:projectAnchor(viewer,before.target);}});
        const afterIn=cameraState(),wasHit=!!measuredAnchor,anchor=measuredAnchor||before.target,inScreen=projectAnchor(viewer,anchor);
        let reversed=false;
        const reverse=await phase(mode+'-'+name+'-out',2000,(_t,d)=>{if(!reversed){wheel(x,y,72);d.wheels++;reversed=true;}});
        const after=cameraState(),screen=projectAnchor(viewer,anchor);
        result.anchor={hit:wasHit,driftIn:Math.hypot(inScreen.x-reference.x,inScreen.y-reference.y),drift:Math.hypot(screen.x-reference.x,screen.y-reference.y),depth:projectedDepth(anchor),before,afterIn,after};
        result.reverse=reverse;
        results.push(result);
      }
      // UI mode transitions/reset and Face View use the real app handlers.
      for(const id of ['perspectiveButton','isoButton','perspectiveButton','resetButton']){
        document.querySelector('#'+id).click();await settle(1000);
        measuredAnchor=null;let sent=false;const before=cameraState();
        const result=await phase('transition-'+id,2000,(_t,d)=>{if(!sent){wheel(520,380,-8);d.wheels++;sent=true;}});
        result.camera={before,after:cameraState()};results.push(result);
      }
      await reset();const [fx,fy]=heavy?[580,400]:[520,380];
      inputElement().dispatchEvent(new MouseEvent('dblclick',{clientX:fx,clientY:fy,bubbles:true,composed:true}));await settle(1500);
      const faceBefore=cameraState();let faceSent=false;
      const face=await phase('face-wheel',2500,(_t,d)=>{if(!faceSent){wheel(fx,fy,-72);d.wheels++;faceSent=true;}});
      face.camera={before:faceBefore,after:cameraState()};results.push(face);
      document.querySelector('#perspectiveButton').click();await settle(1000);let exitSent=false;
      const faceExitBefore=cameraState();const exit=await phase('face-exit-wheel',2000,(_t,d)=>{if(!exitSent){wheel(fx,fy,-8);d.wheels++;exitSent=true;}});
      exit.camera={before:faceExitBefore,after:cameraState()};results.push(exit);
      results.push(await phase('settled-idle',5000));
    }else if(probes){
      await reset();window.__zoomDebug?.clear();status.textContent='Pointermove before first wheel, 5s';
      results.push(await phase('pointer-before-wheel',5000,(t)=>{const start=performance.now();inputElement().dispatchEvent(new PointerEvent('pointermove',{pointerId:7,pointerType:'mouse',clientX:520+(Math.floor(t/34)%2?9:0),clientY:380,bubbles:true,composed:true}));record('pointer.dispatch',performance.now()-start);},60));
      await reset();status.textContent='Single wheel, 2s observation';
      let sent=false;results.push(await phase('single-wheel',2000,(_t,d)=>{if(!sent){wheel(520,380,-72);d.wheels++;sent=true;}}));
      status.textContent='Pointermove after first wheel, 5s';
      results.push(await phase('pointer-after-wheel',5000,(t)=>{const start=performance.now();inputElement().dispatchEvent(new PointerEvent('pointermove',{pointerId:7,pointerType:'mouse',clientX:520+(Math.floor(t/34)%2?9:0),clientY:380,bubbles:true,composed:true}));record('pointer.dispatch',performance.now()-start);},60));
      await reset();status.textContent='Burst stationary hit / miss / moving hit, 5s each';
      for(const type of ['stationary-hit','miss','moving-hit']){
        await reset();results.push(await phase(type,5000,(t,d)=>{const x=type==='miss'?1200:type==='moving-hit'?(d.wheels%2?520:529):520;wheel(x,type==='miss'?120:380,Math.floor(t/250)%2?8:-8);d.wheels++;},60));
      }
      await reset();status.textContent='Read-only hit/miss microbenchmark, 5s';
      results.push(await phase('hit-miss-microbenchmark',5000,()=>{
        source='benchmark';viewer.positionAndNormalFromPoint(520,380);viewer.positionAndNormalFromPoint(1200,120);source='other';
      },60));
      status.textContent='Settled idle, 5s';results.push(await phase('settled-idle',5000));
    }else for(let rep=1;rep<=(query.get('zoomPromotion')==='1'?1:3);rep++){
      await reset();status.textContent=`${rep}/3 idle before`;results.push(await phase('idle-before-'+rep,5000));
      await reset();status.textContent=`${rep}/3 orbit (native keyboard input)`;
      results.push(await phase('orbit-'+rep,5000,(t)=>inputElement().dispatchEvent(new KeyboardEvent('keydown',{key:Math.floor(t/250)%2?'ArrowRight':'ArrowLeft',bubbles:true,cancelable:true,composed:true}))));
      await reset();status.textContent=`${rep}/3 wheel (30 inputs/s)`;
      results.push(await phase('zoom-'+rep,5000,(t,d)=>{wheel(520,380,Math.floor(t/250)%2?8:-8);d.wheels++;}));
      status.textContent=`${rep}/3 idle after`;results.push(await phase('idle-after-'+rep,5000));
    }
    const model=query.get('model')||'',fixture=model.includes('/small/')?'small':model.includes('/school/')?'school':model.includes('dist/current')?'heavy':'5towers';
    const report={suite:query.get('zoomPromotion')==='1'?'desktop-promotion':null,fixture,normalPath:{debugPanel:!!document.querySelector('#zoomDebugPanel')},kind:probes==='regression'?'regression':probes?'probes':'sequence',mode:query.get('legacyZoom')!=='1'?(query.get('zoomDebug')==='1'?'prototype-debug':'prototype'):'default',policy:query.get('zoomPerfRaycast')||'current',rendererPatched,rendererEnvironment,dpr:devicePixelRatio,viewport:{width:innerWidth,height:innerHeight},results};
    output.textContent=`${report.mode} / ${report.policy}: ${results.length} phases. Details saved locally under reports/${report.suite==='desktop-promotion'?'zoom-desktop-promotion/'+fixture:'zoom-performance'}.`;status.textContent='DONE — measurement RAF stopped';
    // Local audit endpoint writes only report files, never model artifacts.
    await fetch('/zoom-perf-report',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(report)});
  }catch(error){status.textContent='ERROR '+error.message;}
  finally{active=null;running=false;for(const button of panel.querySelectorAll('button'))button.disabled=false;}
}
panel.querySelector('#zoomPerfRun').addEventListener('click',()=>run());
panel.querySelector('#zoomPerfProbe').addEventListener('click',()=>run(true));
panel.querySelector('#zoomPerfRegression').addEventListener('click',()=>run('regression'));
