import {createServer} from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import os from 'node:os';
const root=path.resolve('.wrangler/mobile-phase-a');
const manifest=JSON.parse(await fs.readFile(root+'/manifest.json'));
const files=new Map();
for(const entry of manifest.records) {
  const bytes=await fs.readFile(root+'/site'+entry.route);
  if(createHash('sha256').update(bytes).digest('hex')!==entry.sha256) throw Error('Hash mismatch '+entry.route);
  files.set(entry.route,bytes);
}
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.glb':'model/gltf-binary','.jpg':'image/jpeg'};
const server=createServer((req,res)=>{
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);res.end();return;}
  const route=new URL(req.url,'http://localhost').pathname;
  const bytes=files.get(route);
  if(!bytes){res.writeHead(404);res.end('Not allowlisted');return;}
  res.writeHead(200,{'Content-Type':mime[path.extname(route)],'Content-Length':bytes.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  res.end(req.method==='HEAD'?undefined:bytes);
});
server.listen(8420,'0.0.0.0',()=>{
  for(const [name,entries] of Object.entries(os.networkInterfaces())) for(const item of entries||[]) if(item.family==='IPv4'&&!item.internal) console.log(name+': http://'+item.address+':8420/a/viewer.html?model=/shared/dist/current/model.glb and /b/viewer.html?model=/shared/dist/current/model.glb');
});
