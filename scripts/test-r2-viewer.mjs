// Browser smoke test; uses only public viewer/capability URLs, never credentials.
import {spawn} from "node:child_process";
import {mkdtemp,readFile} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import WebSocket from "ws";
const profile=await mkdtemp(path.join(os.tmpdir(),"r2-viewer-check-"));
const child=spawn("C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",["--headless=new","--remote-debugging-port=0",`--user-data-dir=${profile}`,"--no-first-run","--enable-unsafe-swiftshader","about:blank"],{stdio:"ignore",windowsHide:true});
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let socket;
try {
  let port;
  for(let i=0;i<150;i++){try{port=(await readFile(path.join(profile,"DevToolsActivePort"),"utf8")).split("\n")[0];break;}catch{await delay(100);}}
  if(!port)throw new Error("Chrome did not start");
  const tabs=await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket=new WebSocket(tabs.find(tab=>tab.type==="page" && tab.url==="about:blank").webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{socket.once("open",resolve);socket.once("error",reject);});
  let id=0;const pending=new Map();
  socket.on("message",raw=>{const message=JSON.parse(raw);if(pending.has(message.id)){const {resolve,reject,timer}=pending.get(message.id);clearTimeout(timer);pending.delete(message.id);message.error?reject(new Error(message.error.message)):resolve(message.result);}});
  const send=(method,params={})=>new Promise((resolve,reject)=>{const requestId=++id;const timer=setTimeout(()=>{pending.delete(requestId);reject(new Error("CDP timeout"));},30000);pending.set(requestId,{resolve,reject,timer});socket.send(JSON.stringify({id:requestId,method,params}));});
  for(const url of process.argv.slice(2)){
    await send("Page.navigate",{url});let state;
    for(let i=0;i<120;i++){
      await delay(1000);
      const result=await send("Runtime.evaluate",{expression:'JSON.stringify({loaded:!!document.querySelector("model-viewer")?.loaded,visible:!!document.querySelector("model-viewer")?.modelIsVisible,defined:!!customElements.get("model-viewer"),src:document.querySelector("model-viewer")?.src,error:document.querySelector("#error-panel")?.hidden===false})',returnByValue:true});
      state=JSON.parse(result.result.value||"{}");if((state.loaded&&state.visible)||state.error)break;
    }
    console.log(JSON.stringify({url,...state}));
    if(!state.loaded||state.error)process.exitCode=1;
  }
} finally {socket?.close();child.kill();}
