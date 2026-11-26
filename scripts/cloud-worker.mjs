import { createWriteStream, openAsBlob } from "node:fs";
import {
  access,
  appendFile,
  mkdir,
  readFile,
  rename,
  rm,
  stat,
} from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { inspect } from "node:util";
import { sha256File } from "./glb-utils.mjs";
import { assertPublishedArtifactMetadata } from "./published-artifact-validation.mjs";
import { generateThumbnail } from "./generate-thumbnail.mjs";
import { publishModel } from "./publisher-core.mjs";
import { VIEWER_SAFE_PROFILE } from "./publisher-profile.mjs";
import { publisherVersion } from "./publisher-version.mjs";

const MODULE_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(MODULE_DIRECTORY, "..");
const DEFAULT_WORKSPACE = path.join(PROJECT_ROOT, "cloud-worker", "jobs");
const HEARTBEAT_INTERVAL_MS = 60_000;

async function loadEnvironment(filePath = path.join(PROJECT_ROOT, ".env")) {
  let source;
  try {
    source = await readFile(filePath, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const separator = line.indexOf("=");
    if (separator < 1) continue;
    const name = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!(name in process.env)) process.env[name] = value;
  }
}

function argumentValue(name) {
  const inline = process.argv.find((argument) => argument.startsWith(`${name}=`));
  if (inline) return inline.slice(name.length + 1);
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : null;
}

function safeJobId(value) {
  if (!/^[0-9a-f-]{30,40}$/i.test(value || "")) throw new Error(`Cloud API returned an unsafe jobId: ${value}`);
  return value;
}

function formatValue(value) {
  return typeof value === "string" ? value : inspect(value, { depth: 5, breakLength: 120 });
}

function createJobLogger(logPath) {
  const baseConsole = {
    info: console.info.bind(console),
    warn: console.warn.bind(console),
    error: console.error.bind(console),
  };
  async function write(level, values) {
    const line = `[${new Date().toISOString()}] ${level} ${values.map(formatValue).join(" ")}\n`;
    await appendFile(logPath, line, "utf8").catch(() => {});
  }
  return {
    info: (...values) => { baseConsole.info(...values); void write("INFO", values); },
    warn: (...values) => { baseConsole.warn(...values); void write("WARN", values); },
    error: (...values) => { baseConsole.error(...values); void write("ERROR", values); },
  };
}

async function withPublisherLog(logger, operation) {
  const original = { info: console.info, warn: console.warn, error: console.error };
  console.info = (...values) => logger.info(...values);
  console.warn = (...values) => logger.warn(...values);
  console.error = (...values) => logger.error(...values);
  try {
    return await operation();
  } finally {
    Object.assign(console, original);
  }
}

class CloudAPI {
  constructor(baseURL, token) {
    this.baseURL = baseURL.replace(/\/$/, "");
    this.token = token;
  }

  async request(pathname, { method = "GET", body } = {}) {
    let response;
    try {
      response = await fetch(`${this.baseURL}${pathname}`, {
        method,
        headers: {
          Authorization: `Bearer ${this.token}`,
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (error) {
      throw new Error(`Cannot reach Cloud API at ${this.baseURL}: ${error.message}`);
    }
    if (response.status === 204) return null;
    const payload = await response.json().catch(() => null);
    if (!response.ok) throw new Error(payload?.error || `Cloud API HTTP ${response.status}`);
    return payload;
  }

  claim() { return this.request("/api/worker/jobs/claim", { method: "POST" }); }
  heartbeat(jobId) { return this.request(`/api/worker/jobs/${jobId}/heartbeat`, { method: "POST" }); }
  uploadURLs(jobId) { return this.request(`/api/worker/jobs/${jobId}/upload-urls`, { method: "POST" }); }
  ready(jobId, details) { return this.request(`/api/worker/jobs/${jobId}/ready`, { method: "POST", body: details }); }
  failed(jobId, details) { return this.request(`/api/worker/jobs/${jobId}/failed`, { method: "POST", body: details }); }
}

async function downloadFile(url, destination) {
  const temporary = `${destination}.download`;
  await rm(temporary, { force: true });
  const response = await fetch(url, { redirect: "follow" });
  if (!response.ok || !response.body) throw new Error(`Source download failed with HTTP ${response.status}.`);
  await pipeline(Readable.fromWeb(response.body), createWriteStream(temporary, { flags: "wx" }));
  await rename(temporary, destination);
}

async function uploadFile(url, filePath, contentType) {
  const blob = await openAsBlob(filePath, { type: contentType });
  const response = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: blob,
  });
  if (!response.ok) throw new Error(`Artifact upload failed with HTTP ${response.status}: ${await response.text()}`);
}

// Customer uploads use the static triangle merge only when explicitly enabled,
// until that optimizer step has passed independent QA. Local `npm run publish`
// keeps the profile default.
function cloudProfile() {
  return Object.freeze({
    ...VIEWER_SAFE_PROFILE,
    staticTriangleMerge: process.env.CLOUD_STATIC_TRIANGLE_MERGE === "true",
  });
}

async function processJob(api, job, workspaceRoot, { profile, version }) {
  const jobId = safeJobId(job.jobId);
  const jobDirectory = path.join(workspaceRoot, jobId);
  const outputDirectory = path.join(jobDirectory, "output");
  const logsDirectory = path.join(jobDirectory, "logs");
  const sourcePath = path.join(jobDirectory, "source.glb");
  const logPath = path.join(logsDirectory, "worker.log");
  await mkdir(logsDirectory, { recursive: true });
  await rm(outputDirectory, { recursive: true, force: true });
  const logger = createJobLogger(logPath);
  let sourceSha = null;
  let heartbeat;

  const pulse = async () => {
    try {
      await api.heartbeat(jobId);
    } catch (error) {
      logger.warn(`Heartbeat failed: ${error.message}`);
    }
  };

  try {
    logger.info(`QUEUED jobId=${jobId} projectId=${job.projectId} attempt=${job.attempt}`);
    logger.info(`DOWNLOADING key=${job.sourceKey} expectedBytes=${job.sourceSize}`);
    await downloadFile(job.downloadUrl, sourcePath);
    const sourceStats = await stat(sourcePath);
    if (Number.isFinite(job.sourceSize) && sourceStats.size !== job.sourceSize) {
      throw new Error(`Downloaded source size mismatch: expected ${job.sourceSize}, got ${sourceStats.size}.`);
    }
    sourceSha = await sha256File(sourcePath);
    logger.info(`DOWNLOAD_OK bytes=${sourceStats.size} sourceSha=${sourceSha}`);
    heartbeat = setInterval(() => void pulse(), HEARTBEAT_INTERVAL_MS);

    logger.info(`PROCESSING MODEL with publisher ${version.codeSha256} staticTriangleMerge=${profile.staticTriangleMerge}`);
    const result = await withPublisherLog(logger, () => publishModel(sourcePath, {
      projectRoot: PROJECT_ROOT,
      outputDirectory,
      profile,
    }));
    const currentSourceSha = await sha256File(sourcePath);
    if (currentSourceSha !== sourceSha) throw new Error("Source SHA changed during cloud processing.");

    const modelPath = path.join(outputDirectory, "model.glb");
    const metadataPath = path.join(outputDirectory, "metadata.json");
    await Promise.all([access(modelPath), access(metadataPath)]);
    const metadata = JSON.parse(await readFile(metadataPath, "utf8"));
    assertPublishedArtifactMetadata(metadata);
    if (metadata.publisher?.codeSha256 !== version.codeSha256) {
      throw new Error("Artifact was produced by different publisher code than this worker started with. Restart the worker.");
    }
    if (metadata.complexityClass === "TEXTURE_HEAVY"
      || ["HIGH", "EXTREME"].includes(metadata.textureMemory?.riskClass)) {
      logger.warn(
        `TEXTURE_HEAVY WARNING risk=${metadata.textureMemory.riskClass}: `
        + `${metadata.textureMemory.estimatedWithMipmaps} estimated bytes with mipmaps; `
        + `suitability=${metadata.textureMemory.mobileSuitability}`,
      );
    }
    const outputSha = await sha256File(modelPath);
    if (metadata.source?.sha256 !== sourceSha || metadata.output?.sha256 !== outputSha) {
      throw new Error("Publisher output SHA does not match metadata.");
    }
    logger.info(`VALIDATED outputSha=${outputSha} bytes=${metadata.output.sizeBytes}`);

    logger.info("UPLOADING MODEL and validated metadata");
    const urls = await api.uploadURLs(jobId);
    await uploadFile(urls.modelUploadUrl, modelPath, "model/gltf-binary");
    await uploadFile(urls.metadataUploadUrl, metadataPath, "application/json");
    logger.info(`UPLOAD_OK modelKey=${urls.optimizedKey} metadataKey=${urls.metadataKey}`);

    let thumbnailUploaded = false;
    const thumbnailPath = path.join(outputDirectory, "thumbnail.webp");
    try {
      logger.info("GENERATING THUMBNAIL");
      const thumbnail = await generateThumbnail({ modelPath, outputPath: thumbnailPath });
      logger.info("THUMBNAIL_RENDER_OK", thumbnail);
      if (!urls.thumbnailUploadUrl || !urls.thumbnailKey) throw new Error("Cloud API did not provide a thumbnail upload target.");
      logger.info("UPLOADING THUMBNAIL");
      await uploadFile(urls.thumbnailUploadUrl, thumbnailPath, "image/webp");
      thumbnailUploaded = true;
      logger.info(`THUMBNAIL_UPLOAD_OK key=${urls.thumbnailKey} bytes=${thumbnail.sizeBytes}`);
    } catch (thumbnailError) {
      logger.warn(`THUMBNAIL WARNING: ${thumbnailError.message}`);
    }

    const state = await api.ready(jobId, { sourceSha, outputSha, thumbnailUploaded });
    logger.info(`READY jobId=${jobId} projectId=${job.projectId} status=${state.status}`);
    return state;
  } catch (error) {
    logger.error(`FAILED jobId=${jobId}: ${error.stack || error.message}`);
    try {
      const publicError = String(error.message || error).replaceAll(workspaceRoot, "<worker-workspace>");
      await api.failed(jobId, { error: publicError, sourceSha });
    } catch (reportError) {
      logger.error(`Could not report FAILED state: ${reportError.message}`);
    }
    throw error;
  } finally {
    clearInterval(heartbeat);
  }
}

async function run() {
  await loadEnvironment();
  const apiURL = argumentValue("--api") || process.env.CLOUD_API_URL;
  const token = process.env.CLOUD_WORKER_TOKEN;
  const workspaceRoot = path.resolve(process.env.CLOUD_WORKER_ROOT || DEFAULT_WORKSPACE);
  const configuredInterval = Number(argumentValue("--poll") || process.env.CLOUD_POLL_INTERVAL_MS || 15_000);
  const pollInterval = Math.max(5_000, Number.isFinite(configuredInterval) ? configuredInterval : 15_000);
  const once = process.argv.includes("--once");
  if (!apiURL) throw new Error("CLOUD_API_URL is required. Copy .env.example to .env and configure it.");
  if (!token || token === "replace-with-a-long-random-secret") throw new Error("CLOUD_WORKER_TOKEN must be configured with a private random value.");
  await mkdir(workspaceRoot, { recursive: true });

  const api = new CloudAPI(apiURL, token);
  let stopping = false;
  process.once("SIGINT", () => { stopping = true; });
  process.once("SIGTERM", () => { stopping = true; });
  console.info(`Cloud worker API: ${apiURL}`);
  console.info(`Workspace: ${workspaceRoot}`);
  const profile = cloudProfile();
  const version = await publisherVersion();
  console.info(`Publisher code: ${version.codeSha256}`);
  console.info(`Static triangle merge: ${profile.staticTriangleMerge ? "ON" : "OFF"} (CLOUD_STATIC_TRIANGLE_MERGE)`);
  console.info(`Polling every ${(pollInterval / 1000).toFixed(0)} seconds. Waiting for cloud jobs...`);

  do {
    try {
      const job = await api.claim();
      if (job) await processJob(api, job, workspaceRoot, { profile, version });
      else if (once) console.info("No QUEUED jobs.");
    } catch (error) {
      console.error(`Worker cycle failed: ${error.message}`);
      if (once) throw error;
    }
    if (once || stopping) break;
    await new Promise((resolve) => setTimeout(resolve, pollInterval));
  } while (!stopping);
  console.info("Cloud worker stopped.");
}

try {
  await run();
} catch (error) {
  console.error(`\nCLOUD WORKER STOPPED\n${error.stack || error.message}`);
  process.exitCode = 1;
}
