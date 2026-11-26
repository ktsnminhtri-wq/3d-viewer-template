// Preserve live static assets; overlay only bytes extracted from approved ZIP.
import {readFile,writeFile,readdir,mkdir} from 'node:fs/promises';import {createHash} from 'node:crypto';import path from 'node:path';import assert from 'node:assert/strict';
const sha=b=>createHash('sha256').update(b).digest('hex'),root='.wrangler/clipping-rollout';
assert.equal(sha(await readFile('dist/camera-clipping-release/viewer-camera-clipping-payload.zip')),'a9ab32f5a11e92814d5be5bbd01b4540293336432e0544bee5a610c1f66054ce');
const approved={'app.js':'0caceefb1f7332c22af67a0d69f8fe5952e27b045551b77521a3820ec4814c45','instancing-camera.js':'b3c38e203328419be346a77b52ef2dd598295b7fbc74617efc3057802af9dbae','camera-framing.js':'710d8fb22c975e05df0d6fd388037a3983c5ee1842760d024716be5a4a34919f'};
const baseline=[],changed=[];await mkdir(root+'/site',{recursive:true});
for(const file of await readdir('dist/cloud-pages',{recursive:true})){const name=file.replaceAll('\\','/');if(name==='_headers'||!path.extname(name))continue;
  const r=await fetch('https://app.tri-labs.com/'+name,{signal:AbortSignal.timeout(20000)});
  if(r.status!==200)throw Error('Cannot preserve live asset '+name+' '+r.status);
  const bytes=Buffer.from(await r.arrayBuffer());await mkdir(path.dirname(root+'/site/'+name),{recursive:true});await mkdir(path.dirname(root+'/baseline/'+name),{recursive:true});await writeFile(root+'/baseline/'+name,bytes);await writeFile(root+'/site/'+name,bytes);baseline.push({path:name,sha256:sha(bytes),bytes:bytes.length,headers:{contentType:r.headers.get('content-type'),nosniff:r.headers.get('x-content-type-options'),referrerPolicy:r.headers.get('referrer-policy'),permissionsPolicy:r.headers.get('permissions-policy')}});
}
for(const [name,hash] of Object.entries(approved)){const bytes=await readFile(root+'/approved-payload/'+name);assert.equal(sha(bytes),hash);await writeFile(root+'/site/'+name,bytes);changed.push({path:name,sha256:hash,baselineSha256:baseline.find(x=>x.path===name)?.sha256??null});}
const clipManifest=JSON.parse(await readFile('dist/camera-clipping-release/manifest.json'));for(const file of clipManifest.baseline)assert.equal(baseline.find(x=>x.path===file.path)?.sha256,file.sha256,'approved production baseline drift '+file.path);
// Known deployed headers from prior legal release. Authenticated preflight
// must confirm asset/router settings before deploying this directory.
await writeFile(root+'/site/_headers',await readFile('dist/cloud-pages/_headers'));
const config={name:'tri-labs-app',compatibility_date:'2026-09-01',assets:{directory:'./site',html_handling:'auto-trailing-slash',not_found_handling:'404-page'},routes:[{pattern:'app.tri-labs.com',custom_domain:true}]};await writeFile(root+'/wrangler.json',JSON.stringify(config,null,2));
const receipt={approvedZipSha256:'a9ab32f5a11e92814d5be5bbd01b4540293336432e0544bee5a610c1f66054ce',changed,preserved:baseline.filter(x=>!Object.hasOwn(approved,x.path)),baseline};await writeFile(root+'/prepared.json',JSON.stringify(receipt,null,2));console.log({changed:changed.map(x=>x.path),preserved:receipt.preserved.length,baseline:baseline.length});
