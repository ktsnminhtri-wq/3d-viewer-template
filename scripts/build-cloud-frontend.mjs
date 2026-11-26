import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { verifyViewerDependencies } from "./verify-viewer-dependencies.mjs";

// Builds the app.tri-labs.com bundle from a git commit, never from the working
// tree, so unfinished local edits cannot reach production. The file set is the
// dependency closure of the public pages: modules behind debug URL flags are
// shipped only if the committed viewer actually imports them.

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const OUTPUT_DIRECTORY = path.join(PROJECT_ROOT, "dist", "cloud-pages");
export const MANIFEST_PATH = path.join(PROJECT_ROOT, "dist", "cloud-pages.manifest.json");
const CONFIG_PATH = path.join(PROJECT_ROOT, "deploy", "frontend.production.json");

// Published path -> source path in the commit.
const PAGES = {
  "index.html": "cloud.html",
  "cloud.html": "cloud.html",
  "viewer.html": "index.html",
  "view.html": "view.html",
  "privacy.html": "privacy.html",
  "terms.html": "terms.html",
};
// Not referenced by any page, but served today; kept so a deploy does not
// silently remove URLs that might be bookmarked or used by older links.
const EXTRA_FILES = ["lighting-config.json", "assets/spruit-sunrise-1k-hdr.jpg"];
// Generated below; a committed copy is the local development config.
const GENERATED = new Set(["cloud-config.js", "_headers"]);
const FORBIDDEN = /(?:^|\/)(?:[\w-]*debug[\w-]*|[\w-]*performance[\w-]*|[\w-]*prototype[\w-]*)\.js$|\.glb$|(?:^|\/)\.env|wrangler\.|package(?:-lock)?\.json$/i;

const HEADERS = [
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

function git(args, options = {}) {
  return execFileSync("git", args, { cwd: PROJECT_ROOT, maxBuffer: 1 << 30, ...options });
}

export function resolveCommit(ref = "HEAD") {
  try {
    return git(["rev-parse", "--verify", `${ref}^{commit}`], { encoding: "utf8" }).trim();
  } catch {
    throw new Error(`Not a commit: ${ref}`);
  }
}

function readAtCommit(commit, file) {
  try {
    return git(["show", `${commit}:${file}`], { stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    throw new Error(`Missing in commit ${commit.slice(0, 12)}: ${file}`);
  }
}

function localReferences(file, text) {
  let references;
  if (file.endsWith(".html")) {
    references = [
      ...[...text.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]),
      ...[...text.matchAll(/<link\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>/gi)]
        .filter((m) => /rel\s*=\s*["']?(?:stylesheet|modulepreload|preload|icon)/i.test(m[0]))
        .map((m) => m[1]),
    ];
  } else if (file.endsWith(".css")) {
    references = [...text.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)].map((m) => m[1]);
  } else if (/\.m?js$/.test(file)) {
    references = [...text.matchAll(/\b(?:import\s*\(\s*|(?:import|export)\s+(?:[^;]*?\s+from\s*)?)["']([^"']+)["']/g)].map((m) => m[1]);
  } else {
    references = [];
  }
  return references
    .filter((reference) => !/^(?:[a-z]+:|\/\/|#)/i.test(reference))
    .map((reference) => path.posix.normalize(path.posix.join(path.posix.dirname(file), reference.split(/[?#]/)[0])))
    .filter((reference) => !GENERATED.has(reference));
}

export function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

export async function loadProductionConfig() {
  const config = JSON.parse(await readFile(CONFIG_PATH, "utf8"));
  if (!/^https:\/\/[\w.-]+$/.test(config.apiBaseUrl || "")) throw new Error("deploy/frontend.production.json: apiBaseUrl must be an https origin.");
  if (!/^pk_live_[A-Za-z0-9=]+$/.test(config.clerkPublishableKey || "")) {
    throw new Error("deploy/frontend.production.json: clerkPublishableKey must be a Clerk production key (pk_live_…). Refusing to build a bundle without working sign-in.");
  }
  if (!/^[\w.-]+$/.test(config.domain || "")) throw new Error("deploy/frontend.production.json: domain is missing.");
  return config;
}

export async function buildCloudFrontend({ ref = "HEAD" } = {}) {
  const config = await loadProductionConfig();
  const commit = resolveCommit(ref);
  const files = new Map();

  const pending = [...Object.values(PAGES), ...EXTRA_FILES];
  const sources = new Map();
  while (pending.length) {
    const file = pending.pop();
    if (sources.has(file)) continue;
    if (file.startsWith("..") || path.posix.isAbsolute(file)) throw new Error(`Reference escapes the site: ${file}`);
    const bytes = readAtCommit(commit, file);
    sources.set(file, bytes);
    if (/\.(?:html|css|m?js)$/.test(file)) pending.push(...localReferences(file, bytes.toString("utf8")));
  }
  const pageSources = new Set(Object.values(PAGES));
  for (const [file, bytes] of sources) if (!pageSources.has(file)) files.set(file, bytes);
  for (const [published, source] of Object.entries(PAGES)) files.set(published, sources.get(source));
  files.set("cloud-config.js", Buffer.from([
    "// Public production configuration. No secrets belong in this file.",
    "window.CLOUD_MVP_CONFIG = Object.freeze({",
    `  apiBaseUrl: ${JSON.stringify(config.apiBaseUrl)},`,
    `  viewerPath: ${JSON.stringify(config.viewerPath)},`,
    `  clerkPublishableKey: ${JSON.stringify(config.clerkPublishableKey)},`,
    "});",
    "",
  ].join("\n")));
  files.set("_headers", Buffer.from(HEADERS));

  const forbidden = [...files.keys()].filter((file) => FORBIDDEN.test(file));
  if (forbidden.length) throw new Error(`Refusing to bundle development or private files: ${forbidden.join(", ")}`);

  await rm(OUTPUT_DIRECTORY, { recursive: true, force: true });
  for (const [file, bytes] of files) {
    const destination = path.join(OUTPUT_DIRECTORY, ...file.split("/"));
    await mkdir(path.dirname(destination), { recursive: true });
    await writeFile(destination, bytes);
  }
  await verifyViewerDependencies(OUTPUT_DIRECTORY);

  const manifest = {
    domain: config.domain,
    commit,
    files: [...files].map(([file, bytes]) => ({ path: file, size: bytes.length, sha256: sha256(bytes) }))
      .sort((a, b) => a.path.localeCompare(b.path)),
  };
  await writeFile(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  console.info(`Built ${manifest.files.length} files from commit ${commit.slice(0, 12)} into dist/cloud-pages`);
  return manifest;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const refIndex = process.argv.indexOf("--ref");
  await buildCloudFrontend({ ref: refIndex > 0 ? process.argv[refIndex + 1] : "HEAD" });
}
