import {createServer}from'node:http';import{readFile,writeFile,mkdir}from'node:fs/promises';import path from'node:path';import assert from'node:assert/strict';import{createHash}from'node:crypto';
const dir='.wrangler/school-blocker',live='.wrangler/zoom-final-review/live',payload='.wrangler/zoom-final-review/payload',sha=b=>createHash('sha256').update(b).digest('hex');
const m=JSON.parse(await readFile('dist/desktop-zoom-clipping-release/manifest.json'));assert.equal(sha(await readFile('dist/desktop-zoom-clipping-release/'+m.zip.path)),m.zip.sha256);for(const f of m.files)assert.equal(sha(await readFile(payload+'/'+f.path)),f.sha256);await mkdir(dir,{recursive:true});
createServer(async(req,res)=>{try{const u=new URL(req.url,'http://localhost'),name=u.pathname.slice(1)||'viewer.html';let b;
if(name==='school-blocker-report'&&req.method==='POST'){let t='';for await(const c of req){t+=c;if(t.length>1000000)throw Error('large');}const j=JSON.parse(t);assert.equal(j.fixture,'school');await writeFile(dir+'/result.json',JSON.stringify(j,null,2));res.end('Saved');return;}
if(name==='viewer.html')b=(await readFile(live+'/'+name,'utf8')).replace('</body>','<script type="module" src="./school-blocker-harness.js"></script></body>');
else if(name==='school-blocker-harness.js')b=await readFile('scripts/'+name);
else if(name==='regression/school/model.glb')b=await readFile('D:/GLB-TEST/school.glb');
else if(name==='regression/school/metadata.json')b=await readFile('experimental/camera-audit/school/metadata.json');
else if(m.files.some(f=>f.path===name))b=await readFile(payload+'/'+name);
else if(m.preservedBaseline.some(f=>f.path===name))b=await readFile(live+'/'+name);
else throw Error('not allowlisted');res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.glb':'model/gltf-binary'})[path.extname(name)]||'application/octet-stream');res.setHeader('Cache-Control','no-store');res.end(b);
}catch(e){res.writeHead(404);res.end(e.message);}}).listen(8405,'127.0.0.1',()=>console.log('School-only exact ZIP preview8405'));
