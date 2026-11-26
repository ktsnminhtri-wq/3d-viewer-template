import {readFile,readdir,writeFile} from 'node:fs/promises';
const directory=new URL('../reports/zoom-performance/',import.meta.url);
const summary=[];
for(const file of await readdir(directory)){
  if(!file.endsWith('.json')||file==='summary.json')continue;
  const data=JSON.parse(await readFile(new URL(file,directory),'utf8'));
  if(!data.results)continue;
  const groups=new Map();
  for(const phase of data.results){const name=phase.name.replace(/-\d+$/,'');if(!groups.has(name))groups.set(name,[]);groups.get(name).push(phase);}
  for(const [phase,runs] of groups){
    const keys=[...new Set(runs.flatMap(x=>Object.keys(x.metrics)))],metrics={};
    for(const key of keys){const values=runs.map(x=>x.metrics[key]).filter(Boolean),n=values.reduce((a,b)=>a+b.n,0);metrics[key]={n,avg:n?values.reduce((a,b)=>a+b.avg*b.n,0)/n:0,p95ByRun:values.map(x=>x.p95),max:Math.max(...values.map(x=>x.max))};}
    const sum=key=>runs.reduce((a,b)=>a+b[key],0);
    summary.push({file,mode:data.mode,policy:data.policy,kind:data.kind,phase,renderer:data.rendererEnvironment,repetitions:runs.length,elapsedMs:sum('elapsedMs'),inputs:sum('inputs'),wheels:sum('wheels'),cameraEvents:sum('cameraEvents'),renders:sum('renders'),over33ms:sum('over33ms'),over50ms:sum('over50ms'),metrics});
  }
}
await writeFile(new URL('summary.json',directory),JSON.stringify(summary,null,2));
for(const row of summary){
 const out={file:row.file,phase:row.phase,wheels:row.wheels,events:row.cameraEvents,renders:row.renders,stalls:row.over50ms};
 for(const key of ['frame.interval','render.cpu','wheel.dispatch','prototype.total','prototype.hit','prototype.calculation','prototype.update','prototype.telemetry','debug.json','debug.dom',...Object.keys(row.metrics).filter(k=>k.startsWith('hit.'))])if(row.metrics[key])out[key]=row.metrics[key];
 console.log(JSON.stringify(out));
}
