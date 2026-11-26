import {spawn} from 'node:child_process';
import {mkdtemp,readFile,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';import os from 'node:os';import WebSocket from 'ws';import sharp from 'sharp';
const root='experimental/camera-audit';await mkdir(root,{recursive:true});
const profile=await mkdtemp(path.join(os.tmpdir(),'camera-audit-'));
const child=spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',['--headless=new','--remote-debugging-port=0',`--user-data-dir=${profile}`,'--window-size=1280,900','--no-first-run','--enable-unsafe-swiftshader','about:blank'],{stdio:'ignore',windowsHide:true});
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));let socket;
try{
let port;for(let i=0;i<150;i++){try{port=(await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];break;}catch{await delay(100);}}
const tabs=await(await fetch(`http://127.0.0.1:${port}/json/list`)).json();socket=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((resolve,reject)=>{socket.once('open',resolve);socket.once('error',reject);});
let id=0;const pending=new Map();socket.on('message',raw=>{const m=JSON.parse(raw);const p=pending.get(m.id);if(p){clearTimeout(p.timer);pending.delete(m.id);m.error?p.reject(new Error(m.error.message)):p.resolve(m.result);}});
const send=(method,params={})=>new Promise((resolve,reject)=>{const key=++id;const timer=setTimeout(()=>{pending.delete(key);reject(new Error(`CDP timeout ${method}`));},120000);pending.set(key,{resolve,reject,timer});socket.send(JSON.stringify({id:key,method,params}));});
const evaluate=async expression=>{const result=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(result.exceptionDetails)throw new Error(JSON.stringify(result.exceptionDetails));return result.result.value;};
const reports=[];
if(process.argv.includes('--portrait'))await send('Emulation.setDeviceMetricsOverride',{width:800,height:1280,deviceScaleFactor:1,mobile:false});
for(const type of process.argv.find(a=>a.startsWith('--models='))?.slice(9).split(',') || (process.argv.includes('--regression')?['5towers','school','small']:process.argv.includes('--threshold-only')?['instanced']:['instanced','control'])){
const modelPath=['5towers','school','small'].includes(type)?`./regression/${type}/model.glb`:type==='control'?'./control/model.glb':'./dist/current/model.glb';
await send('Page.navigate',{url:`http://localhost:8200/?model=${modelPath}&cameraDebug=1`});
let loaded=false;for(let i=0;i<180;i++){await delay(1000);if(await evaluate('!!document.querySelector("model-viewer")?.loaded && !!window.__cameraDebug')){loaded=true;break;}}if(!loaded)throw new Error('Model failed to load');await delay(3000);
const states=[];
async function record(label,screenshot=false){const state=await evaluate(`window.__cameraDebug.snapshot(${JSON.stringify(label)})`);if(screenshot){await evaluate('document.querySelector("#cameraDebugPanel").style.display="none"');const image=await send('Page.captureScreenshot',{format:'png'});await evaluate('document.querySelector("#cameraDebugPanel").style.display="block"');const file=`${root}/${type}-${label}.png`;await writeFile(file,Buffer.from(image.data,'base64'));const crop=await sharp(Buffer.from(image.data,'base64')).extract({left:300,top:150,width:450,height:470}).toBuffer();const stats=await sharp(crop).stats();state.imageStdDev=stats.channels.slice(0,3).map(c=>c.stdev);}states.push(state);console.log(JSON.stringify({type,...state}));return state;}
await record('initial',true);
await evaluate('document.querySelector("#resetButton").click();document.querySelector("model-viewer").jumpCameraToGoal()');await delay(700);await record('reset',true);
await evaluate('document.querySelector("#isoButton").click();document.querySelector("model-viewer").jumpCameraToGoal()');await delay(700);const iso=await record('iso',true);
if(process.argv.includes('--regression')||process.argv.includes('--heavy-regression')){
  const d=iso.canonicalBounds.diagonal;
  await evaluate(`(()=>{const v=document.querySelector('model-viewer'),o=v.getCameraOrbit();v.cameraOrbit=o.theta+'rad '+o.phi+'rad ${d}m';v.jumpCameraToGoal()})()`);await delay(500);await record('iso-close',true);
  await evaluate('document.querySelector("#perspectiveButton").click();document.querySelector("model-viewer").jumpCameraToGoal()');await delay(500);await record('iso-to-perspective',true);
  await evaluate(`(()=>{const v=document.querySelector('model-viewer'),o=v.getCameraOrbit();v.cameraOrbit=o.theta+'rad '+o.phi+'rad ${d*.6}m';v.jumpCameraToGoal()})()`);await delay(500);await record('perspective-close',true);
  await evaluate('document.querySelector("#isoButton").click();document.querySelector("model-viewer").jumpCameraToGoal()');await delay(500);await record('perspective-to-iso',true);
  await evaluate('document.querySelector("#resetButton").click();document.querySelector("model-viewer").jumpCameraToGoal()');await delay(500);await record('reset-from-iso',true);
  await evaluate('(()=>{const v=document.querySelector("model-viewer"),r=v.getBoundingClientRect();v.dispatchEvent(new MouseEvent("dblclick",{clientX:r.left+r.width/2,clientY:r.top+r.height/2,bubbles:true}));v.jumpCameraToGoal()})()');await delay(500);await record('face',true);
  await evaluate('document.querySelector("#resetButton").click();document.querySelector("model-viewer").jumpCameraToGoal()');await delay(500);await record('face-reset',true);
  const selection=process.argv.find(a=>a.startsWith('--models='))?.slice(9).replaceAll(',','-');
  const name=process.argv.includes('--heavy-regression')?`fixed-heavy${process.argv.includes('--portrait')?'-portrait':''}-report`:selection?`fixed-regression-${selection}`:'fixed-regression-report';
  reports.push({type,states});await writeFile(`${root}/${name}.json`,JSON.stringify(reports,null,2));continue;
}
for(const radius of process.argv.includes('--threshold-only')?[1193.2,1193.1,1193.05,1193,1192.9]:type==='instanced'?[1250,1205,1202,1201.2,1201,1200,1198,1195,1190,200,30]:[200,80,30,15,8,5]){await evaluate(`(()=>{const v=document.querySelector('model-viewer');const o=v.getCameraOrbit();v.cameraOrbit=o.theta+'rad '+o.phi+'rad ${radius}m';v.jumpCameraToGoal();})()`);await delay(400);await record(`r-${radius}`,true);}
if(type==='instanced'){
  await evaluate('(()=>{const v=document.querySelector("model-viewer"),o=v.getCameraOrbit();v.cameraOrbit=o.theta+"rad "+o.phi+"rad 200m";v.jumpCameraToGoal()})()');await delay(500);await record('clip-before',true);
  await evaluate('(()=>{const scene=window.__cameraDebug.scene();scene.camera.near=0.4;scene.camera.far=400;scene.camera.updateProjectionMatrix();scene.queueRender()})()');await delay(500);await record('clip-diagnostic-only',true);
}
await record('before-perspective');await evaluate('document.querySelector("#perspectiveButton").click();document.querySelector("model-viewer").jumpCameraToGoal()');await delay(500);await record('after-perspective',true);
await evaluate('document.querySelector("#resetButton").click();document.querySelector("model-viewer").jumpCameraToGoal()');await delay(500);await record('final-reset',true);
reports.push({type,states});await writeFile(`${root}/${process.argv.includes('--threshold-only')?'threshold-report':'runtime-report'}.json`,JSON.stringify(reports,null,2));
}
}finally{socket?.close();child.kill();}
