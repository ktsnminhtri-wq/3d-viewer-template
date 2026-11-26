// Local measurement only. Never included in the release ZIP.
const v=document.querySelector('#modelViewer'),panel=document.createElement('section');
panel.style.cssText='position:fixed;right:8px;top:8px;z-index:10000;background:#111e;color:white;padding:12px;font:12px monospace;max-width:400px';
panel.innerHTML='<button id="schoolRun">Check school Face + settle</button><pre id="schoolStatus">Waiting for model</pre>';document.body.append(panel);
const button=panel.querySelector('button'),status=panel.querySelector('pre');
function internal(name){for(let o=v;o;o=Object.getPrototypeOf(o))for(const k of Object.getOwnPropertySymbols(o))if(k.description===name)return v[k];}
const wait=ms=>new Promise(r=>setTimeout(r,ms)),state=()=>window.__viewerViewMode.getState();
const meta=await(await fetch('./regression/school/metadata.json')).json(),D=Math.hypot(...meta.bounds.size);
let clip=null,events=[],epoch=0,records=[];
v.addEventListener('camera-change',()=>events.push({type:'camera',ms:performance.now()-epoch}));
function hitPoint(){const r=v.getBoundingClientRect();for(const [fx,fy]of [[.5,.5],[.5,.45],[.48,.45],[.6,.45],[.45,.55],[.6,.55],[.4,.45],[.7,.5]]){const x=r.left+r.width*fx,y=r.top+r.height*fy,h=v.positionAndNormalFromPoint(x,y);if(h)return {x,y,position:{...h.position},normal:{...h.normal}};}throw Error('No confirmed visible HIT');}
function snapshot(label){const s=state(),scene=internal('scene'),h=hitPoint();scene.camera.updateMatrixWorld();scene.target.updateMatrixWorld();const c=scene.camera.clone();if(clip)c.projectionMatrix.copy(clip.projection);const p=c.position.clone().set(h.position.x,h.position.y,h.position.z).applyMatrix4(scene.target.matrixWorld);const depth=p.project(c).z;const o=s.orbit,n=s.faceView?.normal;const direction={x:Math.sin(o.theta)*Math.sin(o.phi),y:Math.cos(o.phi),z:Math.cos(o.theta)*Math.sin(o.phi)};
 const rec={label,ms:performance.now()-epoch,...s,hit:h,depth,near:clip?.near,far:clip?.far,alignment:n?direction.x*n.x+direction.y*n.y+direction.z*n.z:null,contextLost:internal('renderer').threeRenderer.getContext().isContextLost()};records.push(rec);status.textContent=label+'\n'+JSON.stringify({mode:s.viewMode,fov:s.fieldOfView,depth,alignment:rec.alignment},null,2);return rec;}
async function action(id,label){document.querySelector('#'+id).click();await wait(6000);return snapshot(label);}
button.addEventListener('click',async()=>{if(!v.loaded)return;button.disabled=true;records=[];events=[];epoch=performance.now();
try{const scene=internal('scene'),previous=scene.onBeforeRender;scene.onBeforeRender=function(renderer,currentScene,camera,...rest){previous.call(this,renderer,currentScene,camera,...rest);if(camera===scene.camera){clip={near:camera.near,far:camera.far,projection:camera.projectionMatrix.clone()};events.push({type:'render',ms:performance.now()-epoch});}};
 await action('resetButton','reset-before-face');await wait(9000);const confirmed=hitPoint();status.textContent='Confirmed HIT '+JSON.stringify(confirmed);
 internal('input').dispatchEvent(new MouseEvent('dblclick',{clientX:confirmed.x,clientY:confirmed.y,bubbles:true,composed:true,cancelable:true}));await wait(6000);snapshot('face');
 internal('input').dispatchEvent(new WheelEvent('wheel',{clientX:confirmed.x,clientY:confirmed.y,deltaY:-72,deltaMode:0,bubbles:true,composed:true,cancelable:true}));await wait(6000);snapshot('face-wheel');
 await action('perspectiveButton','face-to-perspective');await action('isoButton','perspective-to-iso');await action('perspectiveButton','iso-to-perspective');
 document.querySelector('#resetButton').click();const stop=performance.now()-epoch,startCount=scene.renderCount,startEvents=events.length;status.textContent='Interaction stopped; measuring30s (no test RAF / hit / queueRender)';
 const samples=[];for(let i=0;i<=120;i++){samples.push({ms:performance.now()-epoch-stop,renderCount:scene.renderCount-startCount,cameraEvents:events.slice(startEvents).filter(e=>e.type==='camera').length});if(i<120)await wait(250);}
 const report={fixture:'school',viewport:{width:innerWidth,height:innerHeight},diagonal:D,confirmed,records,idle:{stopMs:stop,durationMs:performance.now()-epoch-stop,events:events.slice(startEvents).map(e=>({...e,ms:e.ms-stop})),samples},allEvents:events};
 const r=await fetch('./school-blocker-report',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(report)});if(!r.ok)throw Error('Save failed');status.textContent='DONE — school Face +30s idle saved';scene.onBeforeRender=previous;
}catch(e){status.textContent='ERROR '+e.message;}finally{button.disabled=false;}});
