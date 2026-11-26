// Isolated test server: production baseline + three-file overlay, no deployment.
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..');
const baseline=path.join(root,'.wrangler/zoom-final-review/live');
const payload=path.join(root,'.wrangler/zoom-final-review/payload');
const models={'small':path.join(root,'model.glb'),'5towers':path.join(root,'experimental/large-model-viewer/artifact/instanced.glb'),'heavy':path.join(root,'dist/current/model.glb'),'school':'D:/GLB-TEST/school.glb'};
createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://localhost');
    if(url.pathname==='/zoom-perf-report'&&req.method==='POST'){
      let body='';for await(const chunk of req){body+=chunk;if(body.length>1000000)throw Error('Report too large');}
      const data=JSON.parse(body);if(!Object.hasOwn(models,data.fixture)||!['sequence','probes','regression'].includes(data.kind)||!['default','prototype','prototype-debug'].includes(data.mode))throw Error('Invalid report');
      const dir=path.join(root,'.wrangler/zoom-final-review/evidence',data.fixture);await mkdir(dir,{recursive:true});await writeFile(path.join(dir,`${data.mode}-${data.kind}.json`),JSON.stringify(data,null,2));res.end('Saved');return;
    }
    let name=decodeURIComponent(url.pathname).slice(1),body;
    if(!name||name==='viewer.html'){
      name='viewer.html';body=await readFile(path.join(baseline,name),'utf8');
      if(url.searchParams.get('zoomPerf')==='1')body=body.replace('</body>','<script type="module" src="./release-harness.js"></script></body>');
    }else if(name==='release-harness.js'){
      body=await readFile(path.join(root,'.wrangler/zoom-final-review/harness.js'),'utf8');
      body=body.replace("record('hit.'+source+'.'+(value?'yes':'no'),performance.now()-start);return value;","if(active&&!measuredAnchor&&value)measuredAnchor={...value.position}; record('hit.'+source+'.'+(value?'yes':'no'),performance.now()-start);return value;");
      body=body.replace("if(probes==='regression'){",`if(query.get('zoomRollback')==='1'){
        await reset();const before=cameraState();let sent=false;
        const result=await phase('native-rollback-wheel',2500,(_t,d)=>{if(!sent){wheel(520,380,-72);d.wheels++;sent=true;}});
        result.camera={before,after:cameraState()};results.push(result);
      }else if(probes==='regression'){`);
    }else if(['app.js','zoom-wheel.js','zoom-interaction.js'].includes(name))body=await readFile(path.join(payload,name));
    else if(/^regression\/(small|5towers|heavy|school)\/(model.glb|metadata.json)$/.test(name)){
      const [,fixture,file]=name.split('/');body=await readFile(file==='model.glb'?models[fixture]:fixture==='heavy'?path.join(root,'dist/current/metadata.json'):path.join(root,'experimental/camera-audit',fixture,'metadata.json'));
      // Earlier audit fixtures kept only bounds. Production framing also
      // requires extension declarations, as published metadata provides.
      if(file==='metadata.json'&&fixture!=='heavy'){
        const glb=await readFile(models[fixture]);const json=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)).toString());
        const metadata=JSON.parse(body);metadata.extensions={used:json.extensionsUsed||[],required:json.extensionsRequired||[]};body=JSON.stringify(metadata);
      }
    }else if(name==='dist/current/model.glb'||name==='dist/current/metadata.json')body=await readFile(path.join(root,name));
    else if(['camera-framing.js','instancing-camera.js','viewer-quality.js','styles.css','sketch-controller.js','sketch-spatial-model.js','sketch.css','lighting-config.json'].includes(name))body=await readFile(path.join(baseline,name));
    else if(/^assets\/[\w./-]+$/.test(name)&&!name.includes('..'))body=await readFile(path.join(root,name));
    else{res.writeHead(404);res.end();return;}
    res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.glb':'model/gltf-binary'})[path.extname(name)]||'application/octet-stream');res.setHeader('Cache-Control','no-store');res.end(body);
  }catch(error){res.writeHead(404);res.end(error.message);}
}).listen(8404,'127.0.0.1',()=>console.log('Isolated release preview http://localhost:8300'));
