// Local UI overlay, immutable GLB fixtures, exact deployed camera/zoom assets.
import fs from 'node:fs/promises';
await fs.mkdir('.wrangler/ui-v1/evidence', { recursive: true });
let source = await fs.readFile('.wrangler/shell-cleanup/server.mjs', 'utf8');
source = source.replace("root='.wrangler/shell-cleanup'", "root='.wrangler/ui-v1'");
source = source.replace("else if(['sketch-controller.js','sketch.css'].includes(name))b=await fs.readFile(name);", `else if(['sketch-controller.js','sketch.css','styles.css','viewer-shell.js'].includes(name))b=await fs.readFile(u.searchParams.get('ui')==='before'&&name!=='viewer-shell.js'?'.wrangler/ui-v1/before/'+name:name);`);
source = source.replace("res.setHeader('Content-Type'", `if(name==='viewer.html'&&u.searchParams.get('ui')==='before')b=b.replace('./styles.css','./styles.css?ui=before').replace('./sketch.css?v=sprint07','./sketch.css?ui=before').replace('./sketch-controller.js?v=sprint07','./sketch-controller.js?ui=before');
res.setHeader('Content-Type'`);
source = source.replace('listen(8407', 'listen(8410').replace('preview8407', 'UI v1 preview8410');
await fs.writeFile('.wrangler/ui-v1/server.mjs', source);
await import('../.wrangler/ui-v1/server.mjs');
