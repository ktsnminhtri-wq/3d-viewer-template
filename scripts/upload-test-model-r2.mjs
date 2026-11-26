import { openAsBlob } from "node:fs";
import { readFile, mkdir, appendFile, writeFile, mkdtemp, copyFile, unlink, rmdir, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { PROJECT_ROOT } from "./publisher-core.mjs";
import { validateSourceArgument, publishQuietly, openURL, formatMiB } from "./one-click-workflow.mjs";
import { validatePublishedArtifact } from "./preview-server.mjs";
import { presignR2 } from "../cloudflare/worker.mjs";
import { sha256File } from "./glb-utils.mjs";

export async function loadR2Environment(envPath = path.join(PROJECT_ROOT, ".env")) {
  let source;
  try { source = await readFile(envPath, "utf8"); }
  catch { throw new Error("Missing/unreadable .env. Configure local R2 credentials first."); }
  const env = { ...process.env };
  for (const raw of source.split(/\r?\n/)) {
    const match = raw.trim().match(/^([A-Z_][A-Z0-9_]*)\s*=\s*(.*)$/);
    if (match && !(match[1] in env)) env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, "$2");
  }
  const missing = ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET", "CLOUD_API_URL"].filter(name => !env[name]);
  if (missing.length) throw new Error(`Missing environment variables: ${missing.join(", ")}`);
  if (env.R2_BUCKET !== "architectural-models") throw new Error("R2_BUCKET must be architectural-models for this workflow.");
  const expected = `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
  if (env.R2_ENDPOINT && env.R2_ENDPOINT.replace(/\/$/, "") !== expected) throw new Error("R2_ENDPOINT does not match R2_ACCOUNT_ID.");
  if (new URL(env.CLOUD_API_URL).protocol !== "https:") throw new Error("CLOUD_API_URL must use HTTPS.");
  env.R2_ENDPOINT = expected;
  return env;
}

export function createTestId(sourcePath, now = new Date()) {
  const stamp = `${now.getFullYear()}${String(now.getMonth()+1).padStart(2,"0")}${String(now.getDate()).padStart(2,"0")}-${String(now.getHours()).padStart(2,"0")}${String(now.getMinutes()).padStart(2,"0")}${String(now.getSeconds()).padStart(2,"0")}`;
  const name = path.basename(sourcePath, path.extname(sourcePath)).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0,60).replace(/-$/, "") || "model";
  return `${stamp}-${name}-${randomBytes(16).toString("hex")}`;
}

export async function uploadFile(env, key, filePath, contentType) {
  const url = await presignR2(env, "PUT", key, 3600, contentType);
  let response;
  try {
    response = await fetch(url, { method: "PUT", headers: { "Content-Type": contentType }, body: await openAsBlob(filePath, { type: contentType }), signal: AbortSignal.timeout(30*60*1000) });
  } catch { throw new Error(`R2 upload network failure: ${key}. Check connectivity and credentials.`); }
  if (!response.ok) {
    // Never echo XML bodies: credential/signature details can be included by S3.
    await response.body?.cancel();
    throw new Error(`R2 upload failed: HTTP ${response.status}, key ${key}. Check R2 credentials and bucket permissions.`);
  }
  await response.body?.cancel();
}

export async function uploadTestModel(sourceArgument, { noOpen = false } = {}) {
  const logFile = path.join(PROJECT_ROOT, "logs", "upload-test-model-r2-last.log");
  await mkdir(path.dirname(logFile), { recursive: true });
  await writeFile(logFile, `Started: ${new Date().toISOString()}\n`, "utf8");
  const log = async message => { console.info(message); await appendFile(logFile, `${message}\n`); };
  const uploaded = [];
  let snapshot;
  try {
    const source = await validateSourceArgument(sourceArgument);
    const env = await loadR2Environment();
    await log(`Input: ${source}`);
    await log("[1/3] Publishing with the existing production publisher...");
    const { metadata } = await publishQuietly(source);
    await validatePublishedArtifact();
    // Freeze the validated pair on disk so another local publish cannot change
    // model/metadata halfway through a long streaming upload.
    snapshot = await mkdtemp(path.join(os.tmpdir(), "r2-upload-"));
    for (const name of ["model.glb", "metadata.json"]) await copyFile(path.join(PROJECT_ROOT,"dist","current",name),path.join(snapshot,name));
    const frozenMetadata=JSON.parse(await readFile(path.join(snapshot,"metadata.json"),"utf8"));
    if (frozenMetadata.output.sha256!==metadata.output.sha256 || (await stat(path.join(snapshot,"model.glb"))).size!==metadata.output.sizeBytes || await sha256File(path.join(snapshot,"model.glb"))!==metadata.output.sha256) throw new Error("Published artifact changed during preparation. Nothing uploaded; run the workflow again without a concurrent publish.");
    await log(`[2/3] Validation PASS; source SHA: ${metadata.source.sha256}; output: ${formatMiB(metadata.output.sizeBytes)}`);
    const testId = createTestId(source);
    const prefix = `test-models/${testId}`;
    for (const [name, type] of [["model.glb", "model/gltf-binary"], ["metadata.json", "application/json"]]) {
      const key = `${prefix}/${name}`;
      const started = Date.now();
      await log(`[3/3] Uploading ${key}`);
      await uploadFile(env, key, path.join(snapshot, name), type);
      uploaded.push(key);
      await log(`Uploaded ${key} in ${((Date.now()-started)/1000).toFixed(1)} seconds`);
    }
    const modelURL = new URL(`/api/test-models/${testId}/model.glb`, env.CLOUD_API_URL);
    const metadataURL = new URL(`/api/test-models/${testId}/metadata.json`, env.CLOUD_API_URL);
    const check = await fetch(metadataURL, { signal: AbortSignal.timeout(30000) });
    if (!check.ok || (await check.json()).output?.sha256 !== metadata.output.sha256) throw new Error("Artifacts uploaded, but API preview route is unavailable or metadata does not match. Deploy the read-only test route; artifacts are retained.");
    const viewerURL = new URL("https://app.tri-labs.com/viewer.html");
    viewerURL.searchParams.set("model", modelURL.href);
    viewerURL.searchParams.set("v", metadata.output.sha256.slice(0,12));
    await log(`Preview: ${viewerURL.href}`);
    await log(`Metadata: ${metadataURL.href}`);
    await log("SUCCESS. No Git operations. No D1 records. URL is a share capability; keep it private.");
    if (!noOpen) openURL(viewerURL.href);
    return { testId, viewerURL: viewerURL.href, metadata };
  } catch (error) {
    await log(`ERROR: ${error.message}`);
    await log(uploaded.length ? `Partial/retained upload: ${uploaded.join(", ")}. No production project was modified.` : "Nothing uploaded to R2.");
    throw error;
  } finally {
    if (snapshot) {
      for (const name of ["model.glb","metadata.json"]) await unlink(path.join(snapshot,name)).catch(()=>{});
      await rmdir(snapshot).catch(()=>{});
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  uploadTestModel(process.argv.slice(2).find(arg => !arg.startsWith("--")), { noOpen: process.argv.includes("--no-open") }).catch(() => { process.exitCode = 1; });
}
