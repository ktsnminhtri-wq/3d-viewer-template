// Local preview: deployed zoom/clipping baseline plus only sketch UI edits.
import fs from 'node:fs/promises';
await fs.mkdir('.wrangler/shell-cleanup/evidence',{recursive:true});
let s=await fs.readFile('scripts/zoom-rollout-server.mjs','utf8');
s=s.replace("root='.wrangler/zoom-rollout'","root='.wrangler/shell-cleanup'");
s=s.replace("root+'/deployment.json'","'.wrangler/zoom-rollout/deployment.json'");
s=s.replaceAll("root+'/live/","'.wrangler/zoom-rollout/live/");
s=s.replace("if(name==='viewer.html')b=", "if(name==='viewer.html')b=");
s=s.replace(".replace('</body>','<script type=\"module\" src=\"./rollout-harness.js\"></script></body>')", ".replace('</body>',u.searchParams.get('audit')==='1'?'<script type=\"module\" src=\"./rollout-harness.js\"></script></body>':'</body>')");
s=s.replace("else if(name==='rollout-harness.js')", "else if(['sketch-controller.js','sketch.css'].includes(name))b=await fs.readFile(name);\nelse if(name==='rollout-harness.js')");
s=s.replace('listen(8406','listen(8407').replace('mirror8406','shell preview8407');
await fs.writeFile('.wrangler/shell-cleanup/server.mjs',s);
await import('../.wrangler/shell-cleanup/server.mjs');
