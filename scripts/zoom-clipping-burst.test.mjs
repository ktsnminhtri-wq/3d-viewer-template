import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const source=(await readFile(new URL('../dist/desktop-zoom-clipping-release/payload/zoom-wheel.js',import.meta.url),'utf8')).replace(/^import .*\n/,'');
function fixture(hit=true,debug=true,boundsReady=true){
  let clock=0,calls=0,mutate,mode='perspective';
  const listeners={},buttons={},attrs={};
  const v={x:0,y:0,z:100,clone(){return {...this,set(x,y,z){this.x=x;this.y=y;this.z=z;return this;}};},set(x,y,z){this.x=x;this.y=y;this.z=z;return this;},distanceTo(){return 100;}};
  const viewer={loaded:true,clientHeight:720,getCameraTarget:()=>({x:0,y:0,z:0}),getCameraOrbit:()=>({radius:100,theta:0,phi:1}),getFieldOfView:()=>35,getAttribute:n=>attrs[n]??null,addEventListener:(n,f)=>listeners[n]=f,positionAndNormalFromPoint(){clock+=350;calls++;return hit?{position:{x:1,y:2,z:3}}:null;},dispatchEvent(){clock+=350;}};
  Object.defineProperty(viewer,'cameraTarget',{set(value){attrs['camera-target']=value;}});
  Object.defineProperty(viewer,'cameraOrbit',{set(value){attrs['camera-orbit']=value;}});
  const window={addEventListener:(n,f)=>listeners['window-'+n]=f,__viewerViewMode:{getState:()=>({viewMode:mode})},__instancingCamera:{getBounds:()=>boundsReady?{diagonal:100}:null,getLimits:()=>({minRadius:1,maxRadius:1000})}};
  let telemetry=0,projections=0,canceled=0;
  viewer.dispatchEvent=()=>{clock+=350;telemetry++;};
  vm.runInNewContext(source,{window,location:{search:debug?'?zoomDebug=1':''},URLSearchParams,document:{querySelector:s=>s==='#modelViewer'?viewer:(buttons[s]??={addEventListener:(_n,f)=>buttons[s].click=f})},performance:{now:()=>clock},MutationObserver:class{constructor(f){mutate=f;}observe(){}},CustomEvent:class{constructor(_n,o){this.detail=o.detail;}},createZoomContext:()=>({getBounds:()=>boundsReady?{diagonal:100}:null,getLimits:()=>({minRadius:1,maxRadius:1000})}),sceneOf:()=>({camera:{position:v,updateMatrixWorld(){},getWorldPosition(){}},target:{updateMatrixWorld(){},worldToLocal(){}}}),normalizeWheel:()=>-8,anchoredStep:()=>({target:{x:0,y:0,z:0},radius:99,scale:.99}),projectAnchor:()=>{projections++;return {x:520,y:380};}});
  return {wheel(x=520,ctrlKey=false){listeners['window-wheel']({composedPath:()=>[viewer],clientX:x,clientY:380,deltaY:-8,ctrlKey,preventDefault(){canceled++;},stopImmediatePropagation(){}});mutate();},advance:ms=>clock+=ms,calls:()=>calls,canceled:()=>canceled,telemetry:()=>telemetry,projections:()=>projections,pointer:x=>listeners.pointermove({clientX:x,clientY:380}),external(){attrs['camera-target']='external';mutate();},event:n=>listeners[n](),reset:()=>buttons['#resetButton'].click(),mode:m=>mode=m};
}
test('slow hit and telemetry do not consume inactivity window; next idle burst reacquires',()=>{const f=fixture();f.wheel();f.advance(120);f.wheel();assert.equal(f.calls(),1);f.advance(301);f.wheel();assert.equal(f.calls(),2);});
test('miss is cached; jitter retained, significant movement invalidates without raycasting',()=>{const f=fixture(false);f.wheel();f.pointer(525);f.wheel(525);assert.equal(f.calls(),1);f.pointer(527);assert.equal(f.calls(),1);f.wheel(527);assert.equal(f.calls(),2);});
test('external state, interaction, load, reset and mode invalidate',()=>{const f=fixture();f.wheel();for(const change of [()=>f.external(),()=>f.event('pointerdown'),()=>f.event('keydown'),()=>f.event('load'),()=>f.reset(),()=>f.mode('iso'),()=>f.mode('face'),()=>f.event('window-viewer-view-mode-change'),()=>f.mode('perspective')]){const before=f.calls();change();f.wheel();assert.equal(f.calls(),before+1);}});
test('normal path has no debug projection/telemetry; ctrl+wheel pinch stays native',()=>{const f=fixture(true,false);f.wheel();f.advance(100);f.wheel();assert.equal(f.calls(),1);assert.equal(f.projections(),0);assert.equal(f.telemetry(),0);f.wheel(520,true);assert.equal(f.calls(),1);f.wheel();assert.equal(f.calls(),2);});
test('unready bounds fail closed instead of falling through to native FOV zoom',()=>{const f=fixture(true,false,false);f.wheel();assert.equal(f.canceled(),1);assert.equal(f.calls(),0);f.wheel(520,true);assert.equal(f.canceled(),1);});
