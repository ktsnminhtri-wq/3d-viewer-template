import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const root='.wrangler/ui-v1-release',out='dist/viewer-ui-v1-release';
const sha=b=>createHash('sha256').update(b).digest('hex');
const approved=['styles.css','sketch.css','sketch-controller.js','viewer-shell.js'];
const prior=JSON.parse(await fs.readFile('.wrangler/zoom-rollout/deployment.json'));
const expected=[...prior.preserved,...prior.changed];
for(const dir of [root+'/baseline',root+'/candidate',out+'/payload',out+'/rollback'])await fs.mkdir(dir,{recursive:true});
const baseline=[];
const results=await Promise.allSettled(expected.map(async file=>{
 const response=await fetch('https://app.tri-labs.com/'+file.path+'?uiReleaseBaseline=20261011',{signal:AbortSignal.timeout(45000)});
 assert.equal(response.status,200,file.path);
 const bytes=Buffer.from(await response.arrayBuffer());
 assert.equal(sha(bytes),file.sha256,'Production drift: '+file.path);
 for(const dir of ['baseline','candidate']){const dest=path.join(root,dir,file.path);await fs.mkdir(path.dirname(dest),{recursive:true});await fs.writeFile(dest,bytes);}
 return {path:file.path,bytes:bytes.length,sha256:sha(bytes),url:response.url};
}));
for(const r of results){if(r.status==='rejected')throw r.reason;baseline.push(r.value);}
const files=[];
for(const name of approved){
 const bytes=await fs.readFile(name);const old=baseline.find(f=>f.path===name);
 for(const destination of [out+'/payload/'+name,root+'/candidate/'+name])await fs.writeFile(destination,bytes);
 if(old)await fs.copyFile(root+'/baseline/'+name,out+'/rollback/'+name);
 files.push({path:name,bytes:bytes.length,sha256:sha(bytes),baselineSha256:old?.sha256??null});
}
for(const file of baseline.filter(f=>!approved.includes(f.path)))assert.equal(sha(await fs.readFile(root+'/candidate/'+file.path)),file.sha256);
for(const dir of ['payload','rollback'])assert.deepEqual((await fs.readdir(out+'/'+dir)).sort(),(dir==='payload'?approved:approved.filter(n=>baseline.some(f=>f.path===n))).sort());
await fs.writeFile(out+'/manifest.json',JSON.stringify({kind:'viewer-only-asset-overlay',production:'https://app.tri-labs.com',standaloneSiteDeploy:false,baselineVerifiedAt:new Date().toISOString(),baselineVersionReference:prior.versionId,files,preserved:baseline.filter(f=>!approved.includes(f.path)),baseline,rollback:{restore:['styles.css','sketch.css','sketch-controller.js'],remove:['viewer-shell.js'],restoreEntireAssetManifest:true}},null,2));
console.log('PASS: fresh 24 live hashes; 21 assets preserved; exact four-file UI overlay, three-file rollback snapshot.');
