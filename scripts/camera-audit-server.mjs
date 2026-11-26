import {createServer} from 'node:http';
import {createReadStream} from 'node:fs';
import {readFile,stat,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..');
const files=new Set(['index.html','app.js','camera-debug.js','styles.css','instancing-camera.js','viewer-quality.js','sketch.css','sketch-controller.js','sketch-spatial-model.js','sketch-renderer.js','lighting-config.json']);
files.add('camera-framing.js');
for(const name of ['zoom-debug.js','zoom-prototype.js','zoom-interaction.js','zoom-performance.js'])files.add(name);
const regressions=new Map([['/regression/5towers/model.glb','D:/GLB-TEST/5towers.glb'],['/regression/school/model.glb','D:/GLB-TEST/school.glb'],['/regression/small/model.glb',path.join(root,'model.glb')]]);
regressions.set('/regression/5towers/model.glb',path.join(root,'experimental/large-model-viewer/artifact/instanced.glb'));
createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');let relative=decodeURIComponent(url.pathname).slice(1)||'index.html';
  if(url.pathname==='/zoom-perf-report'&&req.method==='POST'){
    try{
      let body='';for await(const chunk of req){body+=chunk;if(body.length>1_000_000)throw new Error('Report too large');}
      const report=JSON.parse(body);
      if(!['default','prototype','prototype-debug'].includes(report.mode)||!['current','burst','30hz'].includes(report.policy)||!['sequence','probes','regression'].includes(report.kind))throw new Error('Invalid audit report');
      if(report.suite==='desktop-promotion'&&!['small','5towers','heavy','school'].includes(report.fixture))throw new Error('Invalid fixture');
      const dir=report.suite==='desktop-promotion'?path.join(root,'reports','zoom-desktop-promotion',report.fixture):path.join(root,'reports','zoom-performance');await mkdir(dir,{recursive:true});
      await writeFile(path.join(dir,`${report.mode}-${report.policy}-${report.kind}.json`),JSON.stringify(report,null,2));
      res.writeHead(200);res.end('Saved local measurement');
    }catch(error){res.writeHead(400);res.end(error.message);}return;
  }
  if(regressions.has(url.pathname)){res.setHeader('Content-Type','model/gltf-binary');createReadStream(regressions.get(url.pathname)).pipe(res);return;}
  if(/^\/regression\/(5towers|school|small)\/metadata.json$/.test(url.pathname)){res.setHeader('Content-Type','application/json');createReadStream(path.join(root,'experimental/camera-audit',url.pathname.split('/')[2],'metadata.json')).pipe(res);return;}
  if(relative.startsWith('control/'))relative='experimental/camera-audit/'+relative;
  if(!files.has(relative)&&!['dist/current/model.glb','dist/current/metadata.json','experimental/camera-audit/control/model.glb','experimental/camera-audit/control/metadata.json'].includes(relative)&&!/^assets\/[a-zA-Z0-9_./-]+$/.test(relative)){res.writeHead(404);res.end();return;}
  const file=path.resolve(root,relative);if(!file.startsWith(root+path.sep)){res.writeHead(403);res.end();return;}
  try{await stat(file);res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.glb':'model/gltf-binary'})[path.extname(file)]||'application/octet-stream');res.setHeader('Cache-Control','no-store');createReadStream(file).pipe(res);}catch{res.writeHead(404);res.end();}
}).listen(8200,'127.0.0.1',()=>console.log('Camera audit only: http://localhost:8200/?model=./dist/current/model.glb&cameraDebug=1'));
