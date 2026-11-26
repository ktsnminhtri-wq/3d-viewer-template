import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const root='.wrangler/mobile-phase-a';
const sha=b=>createHash('sha256').update(b).digest('hex');
const manifest=JSON.parse(await fs.readFile(root+'/manifest.json'));
const release=JSON.parse(await fs.readFile('.wrangler/ui-v1-rollout/preflight.json'));
for(const record of manifest.records)assert.equal(sha(await fs.readFile(root+'/site'+record.route)),record.sha256,record.route);
for(const record of manifest.records.filter(r=>r.route.startsWith('/b/'))) {
 const expected=[...release.preserved,...release.changed].find(r=>r.path===record.route.slice(3));
 assert.equal(record.sha256,expected.sha256);
}
const control=await fs.readFile(root+'/site/b/viewer.html','utf8');
const from='<script type="module" src="./sketch-controller.js?v=sprint07"></script>';
const to='<script type="module" src="./viewer-shell.js"></script>';
assert.equal(control.split(from).length,2);
const experiment=Buffer.from(control.replace(from,to));
assert.equal(experiment.toString().replace(to,from),control);
const route='/b/viewer-no-overlay.html';
await fs.mkdir('.wrangler/mobile-phase-c1',{recursive:true});
await fs.writeFile('.wrangler/mobile-phase-c1/phase-a2-manifest.json',JSON.stringify(manifest,null,2));
await fs.writeFile(root+'/site'+route,experiment);
const record={route,bytes:experiment.length,sha256:sha(experiment),source:'UI v1 viewer.html; single script src replacement'};
const existing=manifest.records.findIndex(r=>r.route===route);
if(existing<0)manifest.records.push(record);else manifest.records[existing]=record;
await fs.writeFile(root+'/manifest.json',JSON.stringify(manifest,null,2));
const evidence={preparedAt:new Date().toISOString(),baselineVersion:manifest.baselineB,control:'/b/viewer.html',experiment:route,controlSHA256:sha(Buffer.from(control)),experimentSHA256:record.sha256,exactDiff:{from,to},reason:'Load presentation helper directly to preserve its top-level layout/hint initialization; never import sketch controller, its Three overlay or spatial module.',originalRecordsPreserved:true,records:manifest.records};
await fs.writeFile('.wrangler/mobile-phase-c1/manifest.json',JSON.stringify(evidence,null,2));
console.log(JSON.stringify({controlSHA256:evidence.controlSHA256,experimentSHA256:record.sha256,diff:evidence.exactDiff},null,2));
