import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const source=(await readFile(new URL('../scripts/zoom-clipping-context.txt',import.meta.url),'utf8')).replace('export function','function');
function fixture(){
  const pending=[];let changed;
  const viewer={src:'./regression/5towers/model.glb',dataset:{},getDimensions:()=>({x:3,y:4,z:0})};
  viewer[Symbol('controls')]={options:{minimumRadius:2,maximumRadius:200}};
  const sandbox={viewer,window:{},URL,URLSearchParams,location:{search:''},document:{baseURI:'http://localhost:8300/'},AbortSignal,fetch:url=>new Promise(resolve=>pending.push({url:String(url),resolve})),MutationObserver:class{constructor(fn){changed=fn;}observe(){}}};
  vm.runInNewContext(source+'; context=createZoomContext(viewer);',sandbox);
  return {sandbox,viewer,pending,change(){changed([{attributeName:'src'}]);},async reply(index,size,passed=true){pending[index].resolve({ok:true,json:async()=>({schemaVersion:3,validation:{passed},bounds:{size}})});await new Promise(resolve=>setImmediate(resolve));}};
}
test('reads current native limits without camera writes; dimensions fallback works',()=>{const f=fixture();assert.equal(f.sandbox.context.getBounds().diagonal,5);assert.equal(f.sandbox.context.getLimits().minRadius,2);assert.equal(f.sandbox.context.getLimits().maxRadius,200);assert.equal(f.viewer.cameraTarget,undefined);assert.equal(f.pending[0].url,'http://localhost:8300/regression/5towers/metadata.json');});
test('validated metadata wins and stale source response cannot override it',async()=>{const f=fixture();f.viewer.src='./regression/small/model.glb';f.change();await f.reply(1,[6,8,0]);await f.reply(0,[30,40,0]);assert.equal(f.sandbox.context.getBounds().diagonal,10);});
test('invalid metadata and unresolved limits fail safely',async()=>{const f=fixture();await f.reply(0,[30,40,0],false);assert.equal(f.sandbox.context.getBounds().diagonal,5);f.viewer[Object.getOwnPropertySymbols(f.viewer)[0]].options.maximumRadius=Infinity;assert.equal(f.sandbox.context.getLimits(),null);});

test('canonical clipping bounds take precedence; framing fallback uses 35 degrees',()=>{const f=fixture();f.sandbox.window.__instancingCamera={getBounds:()=>({diagonal:18.415589}),getFraming:()=>({radius:30})};assert.equal(f.sandbox.context.getBounds().diagonal,18.415589);f.sandbox.window.__instancingCamera.getBounds=()=>null;assert.ok(Math.abs(f.sandbox.context.getBounds().diagonal-60*Math.sin(35*Math.PI/360))<1e-9);});
