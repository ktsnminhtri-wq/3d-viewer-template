import {createServer} from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..'),base=path.join(root,'.wrangler/clipping-release/baseline'),payload=path.join(root,'dist/camera-clipping-release/payload');
const models={heavy:'dist/current/model.glb',control:'experimental/camera-audit/control/model.glb',small:'model.glb','5towers':'experimental/large-model-viewer/artifact/instanced.glb',school:'D:/GLB-TEST/school.glb'};
const metadata={heavy:'dist/current/metadata.json',control:'experimental/camera-audit/control/metadata.json',small:'experimental/camera-audit/small/metadata.json','5towers':'experimental/camera-audit/5towers/metadata.json',school:'experimental/camera-audit/school/metadata.json'};
const resolve=f=>path.isAbsolute(f)?f:path.join(root,f);
createServer(async(req,res)=>{try{
  const url=new URL(req.url,'http://localhost');let name=url.pathname.slice(1)||'viewer.html',body;
  if(name==='clipping-report'&&req.method==='POST'){
    let text='';for await(const c of req){text+=c;if(text.length>1000000)throw Error('Report too large');}
    const data=JSON.parse(text);if(!Object.hasOwn(models,data.fixture)||!['baseline','candidate'].includes(data.build))throw Error('Invalid report');
    const dir=path.join(root,'.wrangler/clipping-release/evidence');await mkdir(dir,{recursive:true});await writeFile(path.join(dir,`${data.build}-${data.fixture}.json`),JSON.stringify(data,null,2));res.end('Saved');return;
  }
  if(name==='viewer.html'){body=await readFile(path.join(base,name),'utf8');if(url.searchParams.get('audit')==='1')body=body.replace('</body>','<script type="module" src="./clipping-harness.js"></script></body>');}
  else if(name==='clipping-harness.js')body=await readFile(path.join(root,'scripts/clipping-release-harness.js'));
  else if(['app.js','instancing-camera.js','camera-framing.js'].includes(name))body=await readFile(path.join(url.searchParams.get('baseline')==='1'?base:payload,name));
  else if(/^regression\/(heavy|control|small|5towers|school)\/(model.glb|metadata.json)$/.test(name)){
    const [,fixture,file]=name.split('/');body=await readFile(resolve(file==='model.glb'?models[fixture]:metadata[fixture]));
    if(file==='metadata.json'&&['small','5towers'].includes(fixture)){
      const glb=await readFile(resolve(models[fixture])),j=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)).toString());const m=JSON.parse(body);m.extensions={used:j.extensionsUsed||[],required:j.extensionsRequired||[]};body=JSON.stringify(m);
    }
  }else if(['styles.css','viewer-quality.js','sketch-controller.js','sketch-spatial-model.js','sketch.css','lighting-config.json'].includes(name))body=await readFile(path.join(base,name));
  else{res.writeHead(404);res.end();return;}
  // Baseline HTML gets baseline scripts via query, without editing live bytes.
  if(name==='viewer.html'&&url.searchParams.get('baseline')==='1')body=body.replace('src="./app.js"','src="./app.js?baseline=1"').replace('src="./instancing-camera.js"','src="./instancing-camera.js?baseline=1"');
  res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.json':'application/json','.css':'text/css','.glb':'model/gltf-binary'})[path.extname(name)]||'application/octet-stream');res.setHeader('Cache-Control','no-store');res.end(body);
}catch(e){res.writeHead(404);res.end(e.message);}}).listen(8400,'127.0.0.1',()=>console.log('Clipping only preview http://localhost:8400'));
