import fs from 'node:fs/promises';
// Reuse the existing substantive camera assertions, scoped to this sprint.
let source=await fs.readFile('scripts/validate-zoom-rollout.mjs','utf8');
source=source.replace('.wrangler/zoom-rollout/evidence','.wrangler/shell-cleanup/evidence').replace("['5towers','heavy','school','5towers-rollback']","['5towers','heavy']");
await fs.writeFile('.wrangler/shell-cleanup/validate.mjs',source);
await import('../.wrangler/shell-cleanup/validate.mjs');
