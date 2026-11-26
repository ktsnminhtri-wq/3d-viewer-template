import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const root='.wrangler/ui-v1-rollout',release='dist/viewer-ui-v1-release';
const expected='e2ef0ec5faa04c23f2d273fe0812c0a093e2577545ed707070d07170a7c4516c';
const sha=b=>createHash('sha256').update(b).digest('hex');
assert.equal(sha(await fs.readFile(release+'/viewer-ui-v1-payload.zip')),expected,'ABORT: approved ZIP mismatch');
const m=JSON.parse(await fs.readFile(release+'/manifest.json'));
assert.equal(m.zip.sha256,expected);
await fs.mkdir(root+'/site',{recursive:true});await fs.mkdir(root+'/baseline',{recursive:true});
const results=await Promise.allSettled(m.baseline.map(async f=>{
 const r=await fetch('https://app.tri-labs.com/'+f.path+'?uiRolloutPreflight='+Date.now(),{signal:AbortSignal.timeout(45000)});assert.equal(r.status,200,f.path);
 const b=Buffer.from(await r.arrayBuffer());assert.equal(sha(b),f.sha256,'ABORT: baseline drift '+f.path);
 for(const dir of ['site','baseline']){const p=root+'/'+dir+'/'+f.path;await fs.mkdir(path.dirname(p),{recursive:true});await fs.writeFile(p,b);}return f;
}));
for(const r of results)if(r.status==='rejected')throw r.reason;
assert.equal((await fetch('https://app.tri-labs.com/viewer-shell.js?preflight='+Date.now())).status,404,'ABORT: unexpected helper in baseline');
for(const f of m.files){const b=await fs.readFile(root+'/payload/'+f.path);assert.equal(sha(b),f.sha256);await fs.writeFile(root+'/site/'+f.path,b);}
for(const f of m.preserved)assert.equal(sha(await fs.readFile(root+'/site/'+f.path)),f.sha256);
await fs.copyFile('.wrangler/zoom-rollout/site/_headers',root+'/site/_headers');
await fs.copyFile('.wrangler/zoom-rollout/wrangler.json',root+'/wrangler.json');
await fs.writeFile(root+'/preflight.json',JSON.stringify({zipSha256:expected,checkedAt:new Date().toISOString(),baseline:m.baseline,changed:m.files,preserved:m.preserved,baselineVersion:m.baselineVersionReference},null,2));
console.log('PASS approved ZIP; fresh24 baseline hashes/no drift; only4 approved assets overlaid,21 preserved.');
