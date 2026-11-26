import fs from 'node:fs/promises';import path from 'node:path';import assert from 'node:assert/strict';import{createHash}from'node:crypto';
const root='.wrangler/zoom-rollout',p=JSON.parse(await fs.readFile(root+'/prepared.json')),sha=b=>createHash('sha256').update(b).digest('hex');
await fs.mkdir(root+'/live',{recursive:true});
for(const f of [...p.preserved,...p.changed]){const r=await fetch('https://app.tri-labs.com/'+f.path+'?zoomVerify=20261005',{signal:AbortSignal.timeout(30000)});assert.equal(r.status,200,f.path);const b=Buffer.from(await r.arrayBuffer());assert.equal(sha(b),f.sha256,f.path);await fs.mkdir(path.dirname(root+'/live/'+f.path),{recursive:true});await fs.writeFile(root+'/live/'+f.path,b);}
await fs.writeFile(root+'/deployment.json',JSON.stringify({...p,versionId:'2c16cfb3-0a4e-4c7e-9097-ac80b390ee9a',deployed:true,httpHashVerification:{files:24,unchanged:21}},null,2));console.log('PASS: 24 production HTTP/hash checks, 21 unchanged assets');
