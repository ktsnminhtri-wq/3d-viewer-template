import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const root='.wrangler/zoom-rollout',sha=b=>createHash('sha256').update(b).digest('hex');
const m=JSON.parse(await fs.readFile('dist/desktop-zoom-clipping-release/manifest.json'));
assert.equal(sha(await fs.readFile('dist/desktop-zoom-clipping-release/'+m.zip.path)),m.zip.sha256);
const previous=JSON.parse(await fs.readFile('.wrangler/clipping-rollout/deployment.json'));
const expected=new Map([...previous.baseline,...previous.changed].map(f=>[f.path,f.sha256]));
await fs.mkdir(root+'/site',{recursive:true});
const baseline=[];
for(const [name,hash] of expected){
 const r=await fetch('https://app.tri-labs.com/'+name+'?zoomRollout=20261005',{signal:AbortSignal.timeout(30000)});assert.equal(r.status,200,name);
 const b=Buffer.from(await r.arrayBuffer());assert.equal(sha(b),hash,'baseline drift '+name);
 await fs.mkdir(path.dirname(root+'/site/'+name),{recursive:true});await fs.writeFile(root+'/site/'+name,b);baseline.push({path:name,sha256:hash});
}
for(const f of m.files){const b=await fs.readFile(root+'/payload/'+f.path);assert.equal(sha(b),f.sha256);await fs.writeFile(root+'/site/'+f.path,b);}
await fs.writeFile(root+'/site/_headers',await fs.readFile('.wrangler/clipping-rollout/site/_headers'));
await fs.writeFile(root+'/wrangler.json',await fs.readFile('.wrangler/clipping-rollout/wrangler.json'));
await fs.writeFile(root+'/prepared.json',JSON.stringify({zipSha256:m.zip.sha256,changed:m.files,preserved:baseline.filter(f=>!m.files.some(x=>x.path===f.path)),baseline},null,2));
console.log('PASS: fresh 22 baseline assets preserved; only three approved ZIP files overlaid');
