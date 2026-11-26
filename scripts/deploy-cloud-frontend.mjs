import { spawn } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildCloudFrontend, sha256 } from "./build-cloud-frontend.mjs";

// Deploys app.tri-labs.com from one git commit.
//
//   npm run cloud:deploy-frontend -- --ref <commit>            dry run: build and compare with live
//   npm run cloud:deploy-frontend -- --ref <commit> --yes      deploy, then verify live bytes
//   npm run cloud:deploy-frontend -- --ref <commit> --record   no deploy; record that live already equals this build
//
// deploy/frontend-live.json records what was last deployed. A deploy is refused
// when the live site no longer matches it (someone deployed another way), unless
// --allow-drift is given after checking what changed.

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LIVE_MANIFEST = path.join(PROJECT_ROOT, "deploy", "frontend-live.json");
const NOT_SERVED = new Set(["_headers"]);

const argument = (name) => {
  const index = process.argv.indexOf(name);
  return index > 0 ? process.argv[index + 1] : null;
};
const flag = (name) => process.argv.includes(name);

function liveURL(domain, file) {
  if (file === "index.html") return `https://${domain}/`;
  return `https://${domain}/${file}`;
}

async function fetchLive(domain, file) {
  const url = new URL(liveURL(domain, file));
  url.searchParams.set("deployCheck", String(Date.now()));
  try {
    const response = await fetch(url, { redirect: "follow", cache: "no-store", signal: AbortSignal.timeout(60000) });
    if (response.status === 404) return { status: "missing" };
    if (!response.ok) return { status: "unreachable", detail: `HTTP ${response.status}` };
    return { status: "ok", sha256: sha256(Buffer.from(await response.arrayBuffer())) };
  } catch (error) {
    return { status: "unreachable", detail: error.message };
  }
}

async function compareWithLive(manifest) {
  const rows = [];
  for (const file of manifest.files) {
    if (NOT_SERVED.has(file.path)) { rows.push({ ...file, state: "config" }); continue; }
    const live = await fetchLive(manifest.domain, file.path);
    const state = live.status === "missing" ? "new"
      : live.status === "unreachable" ? "unreachable"
      : live.sha256 === file.sha256 ? "same" : "changed";
    rows.push({ ...file, state, liveSha256: live.sha256 ?? null, detail: live.detail });
  }
  return rows;
}

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: PROJECT_ROOT, shell: false, stdio: "inherit" });
    child.once("error", reject);
    child.once("close", (code) => (code === 0 ? resolve() : reject(new Error(`${command} exited with code ${code}.`))));
  });
}

const ref = argument("--ref");
if (!ref) {
  console.error("Usage: npm run cloud:deploy-frontend -- --ref <commit> [--yes | --record] [--allow-drift]");
  console.error("A commit is required so that only reviewed, committed files can reach production.");
  process.exit(2);
}

const manifest = await buildCloudFrontend({ ref });
const previous = await readFile(LIVE_MANIFEST, "utf8").then(JSON.parse).catch(() => null);
const rows = await compareWithLive(manifest);

const removed = previous
  ? previous.files.filter((old) => !manifest.files.some((file) => file.path === old.path))
  : [];
const drift = [];
if (previous) {
  for (const old of previous.files) {
    if (NOT_SERVED.has(old.path)) continue;
    const row = rows.find((item) => item.path === old.path);
    const liveSha = row ? row.liveSha256 : (await fetchLive(manifest.domain, old.path)).sha256 ?? null;
    if (liveSha && liveSha !== old.sha256) drift.push(old.path);
  }
}

const label = { same: "same     ", changed: "CHANGED  ", new: "NEW      ", unreachable: "UNREACHABLE", config: "config   " };
console.info(`\nCommit ${manifest.commit.slice(0, 12)} -> https://${manifest.domain}/`);
for (const row of rows) console.info(`  ${label[row.state]} ${row.path}${row.detail ? ` (${row.detail})` : ""}`);
for (const file of removed) console.info(`  REMOVED   ${file.path}`);
const changes = rows.filter((row) => row.state === "changed" || row.state === "new").length + removed.length;
console.info(`\n${changes} file(s) would change; ${rows.filter((row) => row.state === "same").length} unchanged.`);
if (!previous) console.info("No deploy/frontend-live.json yet: files only on the live site cannot be listed as REMOVED.");
if (drift.length) console.info(`Live site differs from the last recorded deploy: ${drift.join(", ")}`);

const unreachable = rows.filter((row) => row.state === "unreachable");
if (unreachable.length) {
  console.error("Could not read some live files; refusing to continue without a full comparison.");
  process.exit(1);
}

async function recordLive(deployed) {
  const record = { domain: manifest.domain, commit: manifest.commit, recordedAt: new Date().toISOString(), files: deployed.files };
  await writeFile(LIVE_MANIFEST, `${JSON.stringify(record, null, 2)}\n`, "utf8");
  console.info("Updated deploy/frontend-live.json — commit it so the next deploy can detect drift.");
}

if (flag("--record")) {
  if (changes) {
    console.error("--record only marks a build that is already live; this build differs from the live site.");
    process.exit(1);
  }
  await recordLive(manifest);
  process.exit(0);
}

if (!flag("--yes")) {
  console.info("\nDry run only. Re-run with --yes to deploy this commit.");
  process.exit(0);
}
if (drift.length && !flag("--allow-drift")) {
  console.error("Refusing to deploy over changes that were not recorded here. Check them, then pass --allow-drift.");
  process.exit(1);
}
if (!changes) {
  console.info("Nothing to deploy.");
  process.exit(0);
}

await run(process.execPath, [
  path.join(PROJECT_ROOT, "node_modules", "wrangler", "bin", "wrangler.js"),
  "deploy",
  "--config", "wrangler.frontend.jsonc",
]);

// Wait for the edge to serve the new bytes, then confirm every file.
let pendingFiles = manifest.files.filter((file) => !NOT_SERVED.has(file.path));
for (let attempt = 1; attempt <= 12 && pendingFiles.length; attempt += 1) {
  if (attempt > 1) await new Promise((resolve) => setTimeout(resolve, 5000));
  const results = await Promise.all(pendingFiles.map(async (file) => ({ file, live: await fetchLive(manifest.domain, file.path) })));
  pendingFiles = results.filter(({ file, live }) => live.sha256 !== file.sha256).map(({ file }) => file);
}
if (pendingFiles.length) {
  console.error(`Deployed, but these files do not match yet: ${pendingFiles.map((file) => file.path).join(", ")}`);
  console.error("Check the site before recording; deploy/frontend-live.json was not updated.");
  process.exit(1);
}
console.info("Live site verified byte for byte.");
await recordLive(manifest);
