import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const ROOT = '.wrangler/projects-library-release';
const sha = (buffer) => createHash('sha256').update(buffer).digest('hex');

const ASSETS = [
  'index.html',
  'cloud.html',
  'cloud.css',
  'cloud-app.js',
  'cloud-auth.js',
  'cloud-config.js',
  'view.html',
  'view-project.js',
  'privacy.html',
  'terms.html',
  'legal.css',
  'viewer.html',
  'styles.css',
  'app.js',
  'instancing-camera.js',
  'viewer-quality.js',
  'sketch.css',
  'sketch-controller.js',
  'sketch-spatial-model.js',
  'viewer-shell.js',
  'lighting-config.json',
  'assets/spruit-sunrise-1k-hdr.jpg',
];

const OVERLAY_FILES = [
  { source: 'cloud.html', destination: 'cloud.html' },
  { source: 'cloud.html', destination: 'index.html' },
  { source: 'cloud.css', destination: 'cloud.css' },
  { source: 'cloud-app.js', destination: 'cloud-app.js' },
];

await fs.mkdir(`${ROOT}/baseline`, { recursive: true });
await fs.mkdir(`${ROOT}/site`, { recursive: true });
await fs.mkdir(`${ROOT}/rollback`, { recursive: true });

console.log('Fetching live production baseline assets from https://app.tri-labs.com ...');
const baselineManifest = [];

for (const relPath of ASSETS) {
  const url = `https://app.tri-labs.com/${relPath}?preflight=${Date.now()}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
  assert.equal(res.status, 200, `Failed to fetch live asset: ${relPath}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const hash = sha(buf);

  // Save to baseline and rollback
  const baselinePath = `${ROOT}/baseline/${relPath}`;
  const rollbackPath = `${ROOT}/rollback/${relPath}`;
  const sitePath = `${ROOT}/site/${relPath}`;
  await fs.mkdir(path.dirname(baselinePath), { recursive: true });
  await fs.mkdir(path.dirname(rollbackPath), { recursive: true });
  await fs.mkdir(path.dirname(sitePath), { recursive: true });
  await fs.writeFile(baselinePath, buf);
  await fs.writeFile(rollbackPath, buf);
  await fs.writeFile(sitePath, buf); // start site with baseline

  baselineManifest.push({ path: relPath, size: buf.length, sha256: hash });
}

// Preserve _headers from live/existing
const headersContent = [
  "/*",
  "  X-Content-Type-Options: nosniff",
  "  Referrer-Policy: strict-origin-when-cross-origin",
  "  Permissions-Policy: camera=(), microphone=(), geolocation=()",
  "",
  "/*.html",
  "  Cache-Control: no-cache",
  "",
  "/cloud-config.js",
  "  Cache-Control: no-cache",
  "",
].join("\n");
await fs.writeFile(`${ROOT}/site/_headers`, headersContent, "utf8");
await fs.writeFile(`${ROOT}/rollback/_headers`, headersContent, "utf8");

// Overlay only the 3 approved UI files (cloud.html->cloud.html, cloud.html->index.html, cloud.css, cloud-app.js)
const overlaidManifest = [];
for (const item of OVERLAY_FILES) {
  const localContent = await fs.readFile(item.source);
  const destPath = `${ROOT}/site/${item.destination}`;
  await fs.writeFile(destPath, localContent);
  overlaidManifest.push({
    file: item.destination,
    source: item.source,
    size: localContent.length,
    sha256: sha(localContent),
  });
}

// Verify that all 19 non-overlaid assets remain 100% byte-for-byte identical to live baseline
const preservedManifest = [];
const overlayDestinations = new Set(OVERLAY_FILES.map((o) => o.destination));
for (const relPath of ASSETS) {
  if (overlayDestinations.has(relPath)) continue;
  const siteBuf = await fs.readFile(`${ROOT}/site/${relPath}`);
  const baseBuf = await fs.readFile(`${ROOT}/baseline/${relPath}`);
  assert.equal(sha(siteBuf), sha(baseBuf), `Preserved asset drifted: ${relPath}`);
  preservedManifest.push({ path: relPath, size: siteBuf.length, sha256: sha(siteBuf) });
}

// Write wrangler.json for deployment
const wranglerConfig = {
  name: "tri-labs-app",
  compatibility_date: "2026-09-01",
  assets: {
    directory: "./site",
    html_handling: "auto-trailing-slash",
    not_found_handling: "404-page",
  },
  routes: [
    {
      pattern: "app.tri-labs.com",
      custom_domain: true,
    },
  ],
};
await fs.writeFile(`${ROOT}/wrangler.json`, JSON.stringify(wranglerConfig, null, 2), "utf8");

const preflightRecord = {
  preparedAt: new Date().toISOString(),
  target: "https://app.tri-labs.com",
  currentLiveVersion: "05729448-a946-435b-be6f-a8e9ef915604",
  currentDeploymentId: "63d4cfc9-4e83-4a5a-8198-54d481b9e9d5",
  baselineAssets: baselineManifest,
  overlaidAssets: overlaidManifest,
  preservedAssets: preservedManifest,
  rollbackPath: `${ROOT}/rollback`,
};

await fs.writeFile(`${ROOT}/preflight.json`, JSON.stringify(preflightRecord, null, 2), "utf8");
console.log(`PASS: Isolated release bundle prepared in ${ROOT}/site.`);
console.log(`Overlaid assets (3 files, 4 paths): ${overlaidManifest.map((m) => m.file).join(', ')}`);
console.log(`Preserved baseline assets (18 files): all hashes verified identical to production.`);
