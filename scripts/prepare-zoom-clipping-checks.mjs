import fs from 'node:fs';
fs.appendFileSync('scripts/zoom-clipping-context.test.mjs', `
test('canonical clipping bounds take precedence; framing fallback uses 35 degrees',()=>{const f=fixture();f.sandbox.window.__instancingCamera={getBounds:()=>({diagonal:18.415589}),getFraming:()=>({radius:30})};assert.equal(f.sandbox.context.getBounds().diagonal,18.415589);f.sandbox.window.__instancingCamera.getBounds=()=>null;assert.ok(Math.abs(f.sandbox.context.getBounds().diagonal-60*Math.sin(35*Math.PI/360))<1e-9);});
`);
let s=fs.readFileSync('scripts/zoom-release-server.mjs','utf8').replaceAll('.wrangler/zoom-release/baseline','.wrangler/clipping-rollout/live').replaceAll('dist/desktop-zoom-release','dist/desktop-zoom-clipping-release').replaceAll('.wrangler/zoom-release/evidence','.wrangler/zoom-clipping-release/evidence').replace("['instancing-camera.js',","['camera-framing.js','instancing-camera.js',").replace('listen(8300','listen(8402');
fs.writeFileSync('scripts/zoom-clipping-release-server.mjs',s);
