import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Check the staged assets, including literal dynamic imports, before uploading.
export async function verifyViewerDependencies(directory) {
  const root = path.resolve(directory);
  const pending = ['viewer.html', 'camera-framing.js', 'zoom-wheel.js', 'zoom-interaction.js'];
  const checked = new Set();
  while (pending.length) {
    const relative = pending.pop();
    if (checked.has(relative)) continue;
    const filename = path.resolve(root, relative);
    if (!filename.startsWith(root + path.sep)) throw new Error(`Dependency escapes asset directory: ${relative}`);
    let source;
    try { source = await readFile(filename, 'utf8'); }
    catch { throw new Error(`Missing Viewer deployment dependency: ${relative}`); }
    if (!source.trim()) throw new Error(`Empty Viewer deployment dependency: ${relative}`);
    checked.add(relative);
    const references = relative.endsWith('.html')
      ? [...source.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)].map(match => match[1])
      : [...source.matchAll(/\b(?:import\s*\(\s*|(?:import|export)\s+(?:[^;]*?\s+from\s*)?)["']([^"']+)["']/g)].map(match => match[1]);
    for (const reference of references) {
      if (/^(?:https?:)?\/\//.test(reference)) continue;
      if (!reference.startsWith('.')) throw new Error(`Unsupported local module reference: ${reference}`);
      pending.push(path.normalize(path.join(path.dirname(relative), reference.split(/[?#]/)[0])));
    }
  }
  return [...checked].sort();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(JSON.stringify(await verifyViewerDependencies(process.argv[2] || 'dist/cloud-pages'), null, 2));
}
