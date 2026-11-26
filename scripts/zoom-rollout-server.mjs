import{createServer}from'node:http';import fs from'node:fs/promises';import path from'node:path';
const root='.wrangler/zoom-rollout',models={heavy:'dist/current/model.glb','5towers':'experimental/large-model-viewer/artifact/instanced.glb',school:'D:/GLB-TEST/school.glb'};
createServer(async(req,res)=>{try{const u=new URL(req.url,'http://localhost'),name=u.pathname.slice(1)||'viewer.html';let b;
if(name==='school-blocker-report'&&req.method==='POST'){let t='';for await(const c of req)t+=c;const d=JSON.parse(t);if(!models[d.fixture])throw Error('fixture');await fs.mkdir(root+'/evidence',{recursive:true});await fs.writeFile(root+'/evidence/'+d.fixture+(d.rollback?'-rollback':'')+'.json',JSON.stringify(d,null,2));res.end('Saved');return;}
if(name==='viewer.html')b=(await fs.readFile(root+'/live/viewer.html','utf8')).replace('</body>','<script type="module" src="./rollout-harness.js"></script></body>');
else if(name==='rollout-harness.js'){
b=await fs.readFile('scripts/school-blocker-harness.js','utf8');
b="const fixture=new URLSearchParams(location.search).get('fixture'),rollback=new URLSearchParams(location.search).get('legacyZoom')==='1';\n"+b.replaceAll("'./regression/school/metadata.json'","'./regression/'+fixture+'/metadata.json'").replace("fixture:'school'","fixture,rollback");
b=b.replace("await action('resetButton','reset-before-face');",`await action('resetButton','reset-before-face');
async function wheelCheck(label){const before=snapshot(label+'-before'),h=hitPoint();internal('input').dispatchEvent(new WheelEvent('wheel',{clientX:h.x,clientY:h.y,deltaY:-72,deltaMode:0,bubbles:true,composed:true,cancelable:true}));await wait(6000);snapshot(label+'-after');}
await wheelCheck('perspective-wheel');await action('isoButton','iso-before-wheel');await wheelCheck('iso-wheel');await action('resetButton','reset-after-wheels');`);
}
else if(/^regression\/(heavy|5towers|school)\/(model.glb|metadata.json)$/.test(name)){const[,f,file]=name.split('/');b=await fs.readFile(file==='model.glb'?models[f]:f==='heavy'?'dist/current/metadata.json':'experimental/camera-audit/'+f+'/metadata.json');if(file==='metadata.json'&&f==='5towers'){const g=await fs.readFile(models[f]),j=JSON.parse(g.subarray(20,20+g.readUInt32LE(12)).toString()),m=JSON.parse(b);m.extensions={used:j.extensionsUsed||[],required:j.extensionsRequired||[]};b=JSON.stringify(m);}}
else{const m=JSON.parse(await fs.readFile(root+'/deployment.json'));if(![...m.preserved,...m.changed].some(f=>f.path===name))throw Error('not allowlisted');b=await fs.readFile(root+'/live/'+name);}
res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.json':'application/json','.css':'text/css','.glb':'model/gltf-binary'})[path.extname(name)]||'application/octet-stream');res.setHeader('Cache-Control','no-store');res.end(b);
}catch(e){res.writeHead(404);res.end(e.message);}}).listen(8406,'127.0.0.1',()=>console.log('Fresh production mirror8406, immutable fixtures, local harness only'));
