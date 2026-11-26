// Temporary, observational audit only: explicitly enabled by ?zoomDebug=1.
import {projectAnchor} from './zoom-interaction.js';
const viewer = document.querySelector('#modelViewer');
const panel = document.createElement('pre');
panel.id = 'zoomDebugPanel';
panel.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:9999;max-width:470px;max-height:44vh;overflow:auto;background:#111d;color:#cfe;padding:10px;font:11px monospace;pointer-events:none;white-space:pre-wrap';
document.body.append(panel);
const records = [];
const touches = new Map();
let pointer = null;
let pendingTimer;
const vector = v => v ? {x:v.x,y:v.y,z:v.z} : null;
function snapshot(point = pointer, cached = null) {
  const perf=window.__zoomPerf, previousSource=perf?.source;
  if(perf)perf.source='debug';
  let hit = null;
  try { if (!cached && point && viewer.loaded) hit = viewer.positionAndNormalFromPoint(point.x, point.y); } catch {}
  if(perf)perf.source=previousSource;
  const orbit = viewer.getCameraOrbit?.();
  return {pointer:point, hit:cached?cached.hit:!!hit, hitXYZ:cached?(cached.hit?vector(cached.anchor):null):vector(hit?.position), hitNormal:cached?null:vector(hit?.normal), target:vector(viewer.getCameraTarget?.()), radius:orbit?.radius, fov:viewer.getFieldOfView?.(), modelDiagonal:window.__instancingCamera?.getBounds?.()?.diagonal, mode:window.__viewerViewMode?.getState?.()?.viewMode, sensitivity:viewer.zoomSensitivity, band:viewer.dataset.zoomSensitivityBand, minOrbit:viewer.minCameraOrbit, maxOrbit:viewer.maxCameraOrbit, interpolationDecay:viewer.interpolationDecay};
}
function render(record) {
  const perf=window.__zoomPerf, start=perf?performance.now():0;
  const json=JSON.stringify(record,null,2), serialized=perf?performance.now():0;
  panel.textContent=json;
  if(perf){perf.record('debug.json',serialized-start);perf.record('debug.dom',performance.now()-serialized);}
}
function begin(kind, point, detail) {
  const cached=kind==='prototype'?detail:null;
  const record = {kind, ...detail, before:{...snapshot(point,cached),...detail.before}, after:null};
  record.anchor=detail.anchor||record.before.hitXYZ||record.before.target;
  record.anchorScreenBefore=detail.anchorScreenBefore||projectAnchor(viewer,record.anchor);
  records.push(record); if(records.length>120) records.shift();
  render(record);
  clearTimeout(pendingTimer);
  pendingTimer = setTimeout(() => {
    record.after=snapshot(point,cached); record.zoomStep=record.after.radius-record.before.radius;
    record.anchorScreenAfter=projectAnchor(viewer,record.anchor);
    record.anchorDriftPixels=record.anchorScreenBefore&&record.anchorScreenAfter?Math.hypot(record.anchorScreenAfter.x-record.anchorScreenBefore.x,record.anchorScreenAfter.y-record.anchorScreenBefore.y):null;
    render(record);
  }, 800);
}
viewer.addEventListener('pointermove', e => {
  pointer={x:e.clientX,y:e.clientY};
  if(e.pointerType==='touch' && touches.has(e.pointerId)) {
    touches.set(e.pointerId,pointer);
    if(touches.size===2) {
      const [a,b]=[...touches.values()];
      begin('pinch',{x:(a.x+b.x)/2,y:(a.y+b.y)/2},{separation:Math.hypot(a.x-b.x,a.y-b.y)});
    }
  } else if (!records.length && new URLSearchParams(location.search).get('legacyZoom')==='1') render(snapshot());
}, {capture:true,passive:true});
viewer.addEventListener('pointerdown', e => { if(e.pointerType==='touch') touches.set(e.pointerId,{x:e.clientX,y:e.clientY}); }, {capture:true,passive:true});
for(const name of ['pointerup','pointercancel']) viewer.addEventListener(name,e=>touches.delete(e.pointerId),{capture:true,passive:true});
viewer.addEventListener('wheel',e=>{
  pointer={x:e.clientX,y:e.clientY};
  begin('wheel',pointer,{wheelDelta:e.deltaY,deltaMode:e.deltaMode,normalizedDelta:e.deltaY*(e.deltaMode===1?18:1),nativeDeltaZoom:e.deltaY*(e.deltaMode===1?18:1)*.04*viewer.zoomSensitivity/30});
},{capture:true,passive:true});
window.__zoomDebug = {records,snapshot,clear(){records.length=0;clearTimeout(pendingTimer);render(snapshot());}};
viewer.addEventListener('zoom-prototype-step',e=>begin('prototype',e.detail.pointer,e.detail));
render({status:'Move pointer and scroll to measure zoom.',anchoredWheel:new URLSearchParams(location.search).get('legacyZoom')!=='1'});
