import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const source=(await readFile(new URL('../zoom-debug.js',import.meta.url),'utf8')).replace(/^import .*$/m,'');
test('prototype debug reuses hit and miss in immediate and delayed snapshots; no hover raycast',()=>{
  const handlers={},timers=[];let calls=0;
  const viewer={loaded:true,addEventListener:(n,f)=>handlers[n]=f,positionAndNormalFromPoint(){calls++;return null;},getCameraOrbit:()=>({radius:100}),getCameraTarget:()=>({x:0,y:0,z:0}),getFieldOfView:()=>35,dataset:{},interpolationDecay:75};
  const window={};
  vm.runInNewContext(source,{window,document:{querySelector:()=>viewer,createElement:()=>({style:{}}),body:{append(){}}},location:{search:'?zoomDebug=1'},URLSearchParams,setTimeout:f=>{timers.push(f);return timers.length;},clearTimeout(){},projectAnchor:()=>({x:1,y:2})});
  handlers.pointermove({clientX:520,clientY:380,pointerType:'mouse'});
  for(const hit of [true,false]){
    handlers['zoom-prototype-step']({detail:{pointer:{x:520,y:380},anchor:{x:1,y:2,z:3},hit,before:{target:{x:0,y:0,z:0},radius:100}}});
    timers.at(-1)();const record=window.__zoomDebug.records.at(-1);
    assert.equal(record.before.hit,hit);assert.equal(record.after.hit,hit);assert.equal(record.anchorDriftPixels,0);
  }
  assert.equal(calls,0);
});
