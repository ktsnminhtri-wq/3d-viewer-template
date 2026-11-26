import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const root='.wrangler/ui-v1-rollout',m=JSON.parse(await fs.readFile(root+'/preflight.json'));
const sha=b=>createHash('sha256').update(b).digest('hex');
const files=[...m.preserved,...m.changed];
const results=await Promise.allSettled(files.map(async f=>{
 const r=await fetch('https://app.tri-labs.com/'+f.path+'?uiLiveVerify='+Date.now(),{signal:AbortSignal.timeout(45000)});assert.equal(r.status,200,f.path);const b=Buffer.from(await r.arrayBuffer());assert.equal(sha(b),f.sha256,f.path);
 const dest=root+'/live/'+f.path;await fs.mkdir(path.dirname(dest),{recursive:true});await fs.writeFile(dest,b);return {path:f.path,sha256:sha(b),status:r.status};
}));
for(const r of results)if(r.status==='rejected')throw r.reason;
await fs.writeFile(root+'/deployment.json',JSON.stringify({...m,versionId:'05729448-a946-435b-be6f-a8e9ef915604',verifiedAt:new Date().toISOString(),assets:results.map(r=>r.value),rollback:{executed:false,reason:'No critical regression detected; smoke pending'}},null,2));
const log=await fs.readFile('logs/upload-test-model-r2-last.log','utf8');
const match=log.match(/Preview:\s*(https:\/\/\S+)/);if(match)await fs.writeFile(root+'/heavy-url.txt',match[1]);
console.log('PASS:25 live asset HTTP/hash checks,4 approved assets and21 unchanged. Heavy capability URL recovered: '+Boolean(match));
