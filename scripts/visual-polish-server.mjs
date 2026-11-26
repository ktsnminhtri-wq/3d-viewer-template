// Presentation-only before/after preview; camera and renderer use deployed bytes.
import fs from 'node:fs/promises';
await fs.mkdir('.wrangler/visual-polish',{recursive:true});
let s=await fs.readFile('.wrangler/shell-cleanup/server.mjs','utf8');
s=s.replace("else if(['sketch-controller.js','sketch.css'].includes(name))b=await fs.readFile(name);",`else if(['sketch-controller.js','sketch.css','styles.css'].includes(name))b=await fs.readFile(u.searchParams.get('visual')==='before'&&name!=='sketch-controller.js'?'.wrangler/visual-polish/before/'+name:name);`);
// Carry comparison selection only to stylesheets; no query-driven engine changes.
s=s.replace("res.setHeader('Content-Type'",`if(name==='viewer.html'&&u.searchParams.get('visual')==='before')b=b.replace('./styles.css','./styles.css?visual=before').replace('./sketch.css?v=sprint07','./sketch.css?visual=before');
res.setHeader('Content-Type'`);
s=s.replace('listen(8407','listen(8409').replace('preview8407','preview8409');
await fs.writeFile('.wrangler/visual-polish/server.mjs',s);
await import('../.wrangler/visual-polish/server.mjs');
