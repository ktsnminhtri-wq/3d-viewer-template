import {createServer} from 'node:http';
import {createReadStream} from 'node:fs';
import {readFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {validatePublishedArtifact} from './preview-server.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
await validatePublishedArtifact({root,runSpecValidation:false});
const files=['index.html','styles.css','sketch.css','app.js','instancing-camera.js','camera-framing.js','viewer-quality.js','sketch-controller.js','sketch-spatial-model.js','viewer-shell.js','zoom-interaction.js','zoom-wheel.js','zoom-prototype.js','zoom-debug.js','zoom-performance.js','camera-debug.js','lighting-config.json','measure-controller.js','assets/spruit-sunrise-1k-hdr.jpg'];
const routes=new Map(files.map(file=>['/'+file,path.join(root,file)]));
routes.set('/',path.join(root,'index.html'));
routes.set('/model.glb',path.join(root,'dist/current/model.glb'));
routes.set('/metadata.json',path.join(root,'dist/current/metadata.json'));
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.glb':'model/gltf-binary','.jpg':'image/jpeg'};
createServer(async(req,res)=>{
  const filename=routes.get(new URL(req.url,'http://localhost').pathname);
  if(!filename){res.writeHead(404);res.end();return;}
  try {
    if(filename===path.join(root,'index.html')) {
      const html=(await readFile(filename,'utf8')).replace('</head>','<script type="module" src="./measure-controller.js"></script></head>');
      res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'});res.end(req.method==='HEAD'?'':html);return;
    }
    const size=(await stat(filename)).size;res.writeHead(200,{'Content-Type':types[path.extname(filename)]||'application/octet-stream','Content-Length':size,'Cache-Control':'no-store'});if(req.method==='HEAD')res.end();else createReadStream(filename).pipe(res);
  }catch{res.writeHead(500);res.end();}
}).listen(8460,'127.0.0.1',()=>console.log('Measure V0 development review: http://127.0.0.1:8460/ (validated dist/current only)'));
