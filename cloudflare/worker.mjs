import { assertPublishedArtifactMetadata } from "../scripts/published-artifact-validation.mjs";
import { requireUser } from "./auth.mjs";
import { reviewRoute } from "./review.mjs";

const LEASE_MS = 20 * 60 * 1000;
const SIGNED_URL_SECONDS = 60 * 60;
let schemaReady;

const SCHEMA_STATEMENTS = [`CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  edit_token_hash TEXT NOT NULL,
  current_job_id TEXT,
  created_at TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT 'Untitled Project',
  updated_at TEXT,
  current_status TEXT,
  source_filename TEXT
)`, `CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  source_key TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('QUEUED', 'PROCESSING', 'READY', 'FAILED')),
  error TEXT,
  optimized_key TEXT,
  metadata_key TEXT,
  thumbnail_key TEXT,
  source_sha TEXT,
  output_sha TEXT,
  source_size INTEGER,
  output_size INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0,
  lease_expires_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id)
)`,
"CREATE INDEX IF NOT EXISTS jobs_claim_idx ON jobs(status, lease_expires_at, created_at)",
"CREATE INDEX IF NOT EXISTS jobs_project_idx ON jobs(project_id, created_at DESC)",
"CREATE INDEX IF NOT EXISTS projects_updated_idx ON projects(updated_at DESC)"];

function isoNow() {
  return new Date().toISOString();
}

function allowedOrigin(request, env) {
  const origin = request.headers.get("Origin");
  if (!origin) return "*";
  const allowed = String(env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((value) => value.trim().replace(/\/$/, ""))
    .filter(Boolean);
  if (allowed.includes(origin.replace(/\/$/, ""))) return origin;
  if (env.DEV_MODE === "true" && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)) return origin;
  return null;
}

function corsHeaders(request, env) {
  const origin = allowedOrigin(request, env);
  return {
    ...(origin ? { "Access-Control-Allow-Origin": origin } : {}),
    "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Project-Token",
    "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function json(request, env, value, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8",
      ...corsHeaders(request, env),
      ...extraHeaders,
    },
  });
}

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

async function parseJSON(request) {
  const length = Number(request.headers.get("Content-Length") || 0);
  if (length > 16_384) throw httpError(413, "Request body is too large.");
  try {
    return await request.json();
  } catch {
    throw httpError(400, "Request body must be valid JSON.");
  }
}

async function parseOptionalJSON(request) {
  if (!request.body) return {};
  return parseJSON(request);
}

function projectName(value) {
  const name = String(value || "").trim().replace(/\s+/g, " ");
  if (!name) return "Untitled Project";
  if (name.length > 80) throw httpError(400, "Project name must be 80 characters or fewer.");
  return name;
}

function sourceFilename(value) {
  const filename = String(value || "").trim();
  if (!filename || filename.length > 200 || !/^[^\\/:*?\"<>|]+\.glb$/i.test(filename)) {
    throw httpError(400, "A valid .glb filename is required.");
  }
  return filename;
}

async function sha256Text(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function hmac(key, value, format = "raw") {
  const raw = typeof key === "string" ? new TextEncoder().encode(key) : key;
  const cryptoKey = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const result = await crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(value));
  const bytes = new Uint8Array(result);
  return format === "hex"
    ? [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("")
    : bytes;
}

function encodeRFC3986(value) {
  return encodeURIComponent(value).replace(/[!'()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
}

function encodedObjectPath(key) {
  return key.split("/").map(encodeRFC3986).join("/");
}

export async function presignR2(env, method, key, expires = SIGNED_URL_SECONDS, contentType = null) {
  const endpoint = String(env.R2_ENDPOINT || `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`).replace(/\/$/, "");
  if (!env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY || !env.R2_BUCKET) {
    throw httpError(500, "R2 signing credentials are not configured.");
  }
  const target = new URL(`${endpoint}/${encodeRFC3986(env.R2_BUCKET)}/${encodedObjectPath(key)}`);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const date = amzDate.slice(0, 8);
  const scope = `${date}/auto/s3/aws4_request`;
  const signedHeaders = contentType ? "content-type;host" : "host";
  const query = new URLSearchParams({
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Content-Sha256": "UNSIGNED-PAYLOAD",
    "X-Amz-Credential": `${env.R2_ACCESS_KEY_ID}/${scope}`,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": String(expires),
    "X-Amz-SignedHeaders": signedHeaders,
  });
  const canonicalQuery = [...query.entries()]
    .map(([name, value]) => [encodeRFC3986(name), encodeRFC3986(value)])
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([name, value]) => `${name}=${value}`)
    .join("&");
  const canonicalRequest = [
    method,
    target.pathname,
    canonicalQuery,
    `${contentType ? `content-type:${contentType}\n` : ""}host:${target.host}\n`,
    signedHeaders,
    "UNSIGNED-PAYLOAD",
  ].join("\n");
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    await sha256Text(canonicalRequest),
  ].join("\n");
  const dateKey = await hmac(`AWS4${env.R2_SECRET_ACCESS_KEY}`, date);
  const regionKey = await hmac(dateKey, "auto");
  const serviceKey = await hmac(regionKey, "s3");
  const signingKey = await hmac(serviceKey, "aws4_request");
  query.set("X-Amz-Signature", await hmac(signingKey, stringToSign, "hex"));
  target.search = query.toString();
  return target.href;
}

async function localObjectURL(request, env, method, key) {
  const expires = Math.floor(Date.now() / 1000) + SIGNED_URL_SECONDS;
  const signature = await hmac(env.CLOUD_WORKER_TOKEN, `${method}\n${key}\n${expires}`, "hex");
  const url = new URL(request.url);
  url.pathname = `/api/dev/objects/${encodeURIComponent(key)}`;
  url.search = new URLSearchParams({ method, expires: String(expires), signature }).toString();
  return url.href;
}

async function signedObjectURL(request, env, method, key, contentType = null) {
  return env.DEV_MODE === "true"
    ? localObjectURL(request, env, method, key)
    : presignR2(env, method, key, SIGNED_URL_SECONDS, contentType);
}

async function validateLocalObjectSignature(url, env, method, key) {
  const expectedMethod = url.searchParams.get("method");
  const expires = Number(url.searchParams.get("expires"));
  const supplied = url.searchParams.get("signature") || "";
  if (expectedMethod !== method || !Number.isSafeInteger(expires) || expires < Date.now() / 1000) return false;
  const expected = await hmac(env.CLOUD_WORKER_TOKEN, `${method}\n${key}\n${expires}`, "hex");
  return supplied === expected;
}

async function ensureSchema(env) {
  schemaReady ??= env.DB.batch(SCHEMA_STATEMENTS.map((statement) => env.DB.prepare(statement))).catch((error) => {
    schemaReady = undefined;
    throw error;
  });
  await schemaReady;
}

function requireWorker(request, env) {
  const token = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "") || "";
  if (!env.CLOUD_WORKER_TOKEN || token !== env.CLOUD_WORKER_TOKEN) throw httpError(401, "Worker authorization failed.");
}

async function requireProjectEditor(request, env, projectId) {
  if (!validId(projectId)) throw httpError(400, "Project ID is invalid.");
  const project = await env.DB.prepare("SELECT * FROM projects WHERE id = ?").bind(projectId).first();
  if (!project) throw httpError(404, "Project was not found.");
  if (project.owner_user_id) {
    const user = await requireUser(request, env);
    if (user.id !== project.owner_user_id) throw httpError(403, "Only the project owner can edit this project.");
    return project;
  }
  // Unclaimed legacy projects keep their existing capability until migration.
  const token = request.headers.get("X-Project-Token") || "";
  if (!token || await sha256Text(token) !== project.edit_token_hash) throw httpError(403, "Project edit token is invalid.");
  return project;
}

function validId(value) {
  return /^[0-9a-f]{8}-[0-9a-f-]{27,36}$/i.test(value || "");
}

function jobKeys(projectId, jobId) {
  return {
    sourceKey: `projects/${projectId}/source/source.glb`,
    optimizedKey: `projects/${projectId}/current/${jobId}/model.glb`,
    metadataKey: `projects/${projectId}/current/${jobId}/metadata.json`,
    thumbnailKey: `projects/${projectId}/current/${jobId}/thumbnail.webp`,
  };
}

function publicViewerMetadata(metadata) {
  const numericFields = (object, fields) => Object.fromEntries(fields
    .filter(key => Number.isFinite(object?.[key])).map(key => [key, object[key]]));
  const bounds = Object.fromEntries(["min", "max", "size", "center", "cameraTarget"]
    .filter(key => Array.isArray(metadata.bounds?.[key]) && metadata.bounds[key].length === 3 && metadata.bounds[key].every(Number.isFinite))
    .map(key => [key, metadata.bounds[key]]));
  return {
    schemaVersion: metadata.schemaVersion,
    validation: { passed: metadata.validation?.passed === true },
    bounds,
    counts: numericFields(metadata.counts, ["scenes", "nodes", "meshes", "meshInstances", "primitives", "drawCalls", "storedTriangles", "renderedTriangles", "materials", "textures", "animations"]),
    textures: numericFields(metadata.textures, ["totalBytes", "maxWidth", "maxHeight", "transparentCount", "oversizedCount", "duplicateCount", "estimatedGPUBytesRGBA8WithMipmaps"]),
  };
}

async function projectState(env, projectId) {
  if (!validId(projectId)) throw httpError(400, "Project ID is invalid.");
  const project = await env.DB.prepare("SELECT * FROM projects WHERE id = ?").bind(projectId).first();
  if (!project) throw httpError(404, "Project was not found.");
  const job = await env.DB.prepare(
    "SELECT * FROM jobs WHERE project_id = ? ORDER BY created_at DESC LIMIT 1",
  ).bind(projectId).first();
  const currentJob = project.current_job_id
    ? await env.DB.prepare(
      "SELECT id, thumbnail_key FROM jobs WHERE id = ? AND status = 'READY'",
    ).bind(project.current_job_id).first()
    : null;
  return {
    projectId,
    projectName: project.name || "Untitled Project",
    createdAt: project.created_at,
    status: job?.status ?? null,
    jobId: job?.id ?? null,
    currentJobId: project.current_job_id ?? null,
    sourceFilename: project.source_filename ?? null,
    error: job?.status === "FAILED" ? "Processing failed. Upload another GLB and try again." : null,
    sourceSize: job?.source_size ?? null,
    outputSize: job?.output_size ?? null,
    sourceSha: job?.source_sha ?? null,
    outputSha: job?.output_sha ?? null,
    ready: Boolean(project.current_job_id),
    thumbnailAvailable: Boolean(currentJob?.thumbnail_key),
    thumbnailVersion: currentJob?.thumbnail_key ? currentJob.id : null,
    updatedAt: project.updated_at ?? job?.updated_at ?? project.created_at,
  };
}

async function handleDevObject(request, env, key) {
  if (env.DEV_MODE !== "true") throw httpError(404, "Not found.");
  const url = new URL(request.url);
  if (!await validateLocalObjectSignature(url, env, request.method, key)) throw httpError(403, "Object URL is invalid or expired.");
  if (request.method === "PUT") {
    await env.MODELS.put(key, request.body, {
      httpMetadata: { contentType: request.headers.get("Content-Type") || "application/octet-stream" },
    });
    return new Response(null, { status: 201, headers: corsHeaders(request, env) });
  }
  if (request.method === "GET") {
    const object = await env.MODELS.get(key);
    if (!object) throw httpError(404, "Object was not found.");
    return new Response(object.body, {
      headers: {
        ...corsHeaders(request, env),
        "Content-Type": object.httpMetadata?.contentType || "application/octet-stream",
        ETag: object.httpEtag,
      },
    });
  }
  throw httpError(405, "Method not allowed.");
}

async function route(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/$/, "") || "/";

  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(request, env) });

  // Read-only capability URLs, isolated from project/job records. No listing route.
  const testArtifact = path.match(/^\/api\/test-models\/(\d{8}-\d{6}-[a-z0-9-]{1,60}-[a-f0-9]{32})\/(model\.glb|metadata\.json)$/);
  if (testArtifact && request.method === "GET") {
    const prefix = `test-models/${testArtifact[1]}`;
    const report = await env.MODELS.get(`${prefix}/metadata.json`);
    if (!report) throw httpError(404, "Test artifact is not ready.");
    const metadata = await report.json();
    try { assertPublishedArtifactMetadata(metadata); }
    catch { throw httpError(409, "Test artifact validation failed."); }
    const model = await env.MODELS.head(`${prefix}/model.glb`);
    if (!model || model.size !== metadata.output.sizeBytes) throw httpError(409, "Test artifact is incomplete.");
    const object = testArtifact[2] === "metadata.json" ? { body: JSON.stringify(metadata) } : await env.MODELS.get(`${prefix}/model.glb`);
    if (!object) throw httpError(404, "Test artifact is unavailable.");
    const headers = new Headers(corsHeaders(request, env));
    headers.set("Content-Type", testArtifact[2] === "model.glb" ? "model/gltf-binary" : "application/json");
    headers.set("Cache-Control", "no-store");
    headers.set("X-Content-Type-Options", "nosniff");
    return new Response(object.body, { headers });
  }

  if (path.startsWith("/api/test-models")) throw httpError(404, "Not found.");
  await ensureSchema(env);
  const review = await reviewRoute(request, env, path);
  if (review) return json(request, env, review);
  if (path === "/api/health" && request.method === "GET") {
    return json(request, env, { ok: true, service: "architectural-model-cloud-mvp", devMode: env.DEV_MODE === "true" });
  }

  const devObject = path.match(/^\/api\/dev\/objects\/(.+)$/);
  if (devObject) return handleDevObject(request, env, decodeURIComponent(devObject[1]));

  if (path === "/api/projects/list" && request.method === "POST") {
    const user = await requireUser(request, env);
    const body = await parseJSON(request);
    if (!Array.isArray(body.projects) || body.projects.length > 100) {
      throw httpError(400, "projects must be an array with at most 100 entries.");
    }
    const projects = [];
    for (const item of body.projects) {
      if (!validId(item?.projectId) || typeof item?.editToken !== "string") continue;
      const project = await env.DB.prepare("SELECT edit_token_hash, owner_user_id FROM projects WHERE id = ?").bind(item.projectId).first();
      if (project?.owner_user_id && project.owner_user_id !== user.id) continue;
      if (!project || await sha256Text(item.editToken) !== project.edit_token_hash) continue;
      projects.push(await projectState(env, item.projectId));
    }
    projects.sort((left, right) => String(right.updatedAt).localeCompare(String(left.updatedAt)));
    return json(request, env, { projects });
  }

  if (path === "/api/projects" && request.method === "POST") {
    const user = await requireUser(request, env);
    const body = await parseOptionalJSON(request);
    const projectId = crypto.randomUUID();
    const editToken = `${crypto.randomUUID()}${crypto.randomUUID().replaceAll("-", "")}`;
    const createdAt = isoNow();
    const name = projectName(body.name);
    await env.DB.prepare(
      "INSERT INTO projects (id, edit_token_hash, created_at, name, updated_at, owner_user_id) VALUES (?, ?, ?, ?, ?, ?)",
    ).bind(projectId, await sha256Text(editToken), createdAt, name, createdAt, user.id).run();
    return json(request, env, { projectId, projectName: name, createdAt, updatedAt: createdAt }, 201);
  }

  if (path === "/api/auth/session" && request.method === "GET") {
    const user = await requireUser(request, env);
    return json(request, env, { user: { id: user.providerSubject } });
  }

  if (path === "/api/projects" && request.method === "GET") {
    const user = await requireUser(request, env);
    const { results } = await env.DB.prepare("SELECT id FROM projects WHERE owner_user_id = ? ORDER BY updated_at DESC, id")
      .bind(user.id).all();
    const projects = await Promise.all(results.map(row => projectState(env, row.id)));
    return json(request, env, { projects });
  }

  const claimRequest = path.match(/^\/api\/projects\/([^/]+)\/claim$/);
  if (claimRequest && request.method === "POST") {
    const user = await requireUser(request, env);
    const projectId = claimRequest[1];
    if (!validId(projectId)) throw httpError(400, "Project ID is invalid.");
    const project = await env.DB.prepare("SELECT owner_user_id, edit_token_hash FROM projects WHERE id = ?").bind(projectId).first();
    if (!project) throw httpError(404, "Project was not found.");
    if (project.owner_user_id === user.id) return json(request, env, { claimed: true, projectId });
    if (project.owner_user_id) throw httpError(403, "Project already belongs to another account.");
    const token = request.headers.get("X-Project-Token") || "";
    if (!token || await sha256Text(token) !== project.edit_token_hash) throw httpError(403, "Legacy edit ownership must be proven.");
    // Compare-and-set makes competing claims atomic; a second account cannot steal ownership.
    const result = await env.DB.prepare("UPDATE projects SET owner_user_id = ? WHERE id = ? AND owner_user_id IS NULL AND edit_token_hash = ?")
      .bind(user.id, projectId, project.edit_token_hash).run();
    if (!result.meta.changes) {
      const current = await env.DB.prepare("SELECT owner_user_id FROM projects WHERE id = ?").bind(projectId).first();
      if (current?.owner_user_id !== user.id) throw httpError(409, "Project was claimed by another account.");
    }
    return json(request, env, { claimed: true, projectId });
  }

  const privateProject = path.match(/^\/api\/projects\/([^/]+)\/manage$/);
  if (privateProject && request.method === "GET") {
    const user = await requireUser(request, env);
    const project = await env.DB.prepare("SELECT owner_user_id FROM projects WHERE id = ?").bind(privateProject[1]).first();
    if (!project || project.owner_user_id !== user.id) throw httpError(403, "Only the project owner can manage this project.");
    return json(request, env, await projectState(env, privateProject[1]));
  }

  const projectStatus = path.match(/^\/api\/projects\/([^/]+)$/);
  if (projectStatus && request.method === "GET") {
    const state = await projectState(env, projectStatus[1]);
    // Public viewer needs only the READY pointer, never source/job/private identity.
    return json(request, env, { projectId: state.projectId, projectName: state.projectName,
      ready: state.ready, currentJobId: state.currentJobId });
  }

  const uploadRequest = path.match(/^\/api\/projects\/([^/]+)\/uploads$/);
  if (uploadRequest && request.method === "POST") {
    const projectId = uploadRequest[1];
    await requireProjectEditor(request, env, projectId);
    const body = await parseJSON(request);
    const filename = sourceFilename(body.filename);
    if (body.contentType && body.contentType !== "model/gltf-binary" && body.contentType !== "application/octet-stream") {
      throw httpError(400, "Unsupported GLB content type.");
    }
    const active = await env.DB.prepare(
      "SELECT id FROM jobs WHERE project_id = ? AND status IN ('QUEUED', 'PROCESSING') LIMIT 1",
    ).bind(projectId).first();
    if (active) throw httpError(409, "This project already has a queued or processing job.");
    const jobId = crypto.randomUUID();
    const { sourceKey } = jobKeys(projectId, jobId);
    return json(request, env, {
      jobId,
      uploadUrl: await signedObjectURL(request, env, "PUT", sourceKey, "model/gltf-binary"),
      filename,
      expiresIn: SIGNED_URL_SECONDS,
    }, 201);
  }

  const queueRequest = path.match(/^\/api\/projects\/([^/]+)\/queue$/);
  if (queueRequest && request.method === "POST") {
    const projectId = queueRequest[1];
    await requireProjectEditor(request, env, projectId);
    const body = await parseJSON(request);
    if (!validId(body.jobId)) throw httpError(400, "jobId is invalid.");
    const filename = sourceFilename(body.filename);
    const keys = jobKeys(projectId, body.jobId);
    const source = await env.MODELS.head(keys.sourceKey);
    if (!source) throw httpError(409, "Source upload is not present in R2 yet.");
    const active = await env.DB.prepare(
      "SELECT id FROM jobs WHERE project_id = ? AND status IN ('QUEUED', 'PROCESSING') LIMIT 1",
    ).bind(projectId).first();
    if (active) throw httpError(409, "This project already has a queued or processing job.");
    const now = isoNow();
    await env.DB.batch([
      env.DB.prepare(`
        INSERT INTO jobs (id, project_id, source_key, status, source_size, created_at, updated_at)
        VALUES (?, ?, ?, 'QUEUED', ?, ?, ?)
      `).bind(body.jobId, projectId, keys.sourceKey, source.size, now, now),
      env.DB.prepare(
        "UPDATE projects SET current_status = 'QUEUED', source_filename = ?, updated_at = ? WHERE id = ?",
      ).bind(filename, now, projectId),
    ]);
    return json(request, env, await projectState(env, projectId), 201);
  }

  const modelRequest = path.match(/^\/api\/projects\/([^/]+)\/model$/);
  if (modelRequest && request.method === "GET") {
    const project = await env.DB.prepare("SELECT current_job_id FROM projects WHERE id = ?").bind(modelRequest[1]).first();
    if (!project?.current_job_id) throw httpError(404, "This project has no READY model.");
    // When a viewer pins a revision, never serve a different artifact under it.
    const requestedRevision = url.searchParams.get("v");
    if (requestedRevision && requestedRevision !== project.current_job_id) throw httpError(409, "Model revision changed; reopen the project.");
    const job = await env.DB.prepare(
      "SELECT optimized_key, output_sha FROM jobs WHERE id = ? AND status = 'READY'",
    ).bind(project.current_job_id).first();
    if (!job?.optimized_key) throw httpError(404, "READY model is unavailable.");
    const object = await env.MODELS.get(job.optimized_key);
    if (!object) throw httpError(404, "READY model is unavailable.");
    const headers = new Headers(corsHeaders(request, env));
    object.writeHttpMetadata(headers);
    headers.set("Cache-Control", "no-store");
    headers.set("Content-Type", "model/gltf-binary");
    headers.set("ETag", object.httpEtag);
    return new Response(object.body, { headers });
  }

  const thumbnailRequest = path.match(/^\/api\/projects\/([^/]+)\/thumbnail\/([^/]+)$/);
  if (thumbnailRequest && request.method === "GET") {
    const [projectId, jobId] = thumbnailRequest.slice(1);
    if (!validId(projectId) || !validId(jobId)) throw httpError(400, "Project or job ID is invalid.");
    const project = await env.DB.prepare("SELECT current_job_id FROM projects WHERE id = ?").bind(projectId).first();
    if (!project || project.current_job_id !== jobId) throw httpError(404, "Current project thumbnail is unavailable.");
    const job = await env.DB.prepare(
      "SELECT thumbnail_key FROM jobs WHERE id = ? AND project_id = ? AND status = 'READY'",
    ).bind(jobId, projectId).first();
    const object = job?.thumbnail_key ? await env.MODELS.get(job.thumbnail_key) : null;
    if (!object) throw httpError(404, "Current project thumbnail is unavailable.");
    const headers = new Headers(corsHeaders(request, env));
    object.writeHttpMetadata(headers);
    headers.set("Cache-Control", "public, max-age=31536000, immutable");
    headers.set("Content-Type", "image/webp");
    headers.set("ETag", object.httpEtag);
    return new Response(object.body, { headers });
  }

  const metadataRequest = path.match(/^\/api\/projects\/([^/]+)\/(?:metadata|metadata\.json)$/);
  if (metadataRequest && request.method === "GET") {
    const project = await env.DB.prepare("SELECT current_job_id FROM projects WHERE id = ?").bind(metadataRequest[1]).first();
    if (!project?.current_job_id) throw httpError(404, "This project has no READY metadata.");
    const requestedRevision = url.searchParams.get("v");
    if (requestedRevision && requestedRevision !== project.current_job_id) throw httpError(409, "Model revision changed; reopen the project.");
    const job = await env.DB.prepare("SELECT metadata_key FROM jobs WHERE id = ? AND status = 'READY'").bind(project.current_job_id).first();
    const object = job?.metadata_key ? await env.MODELS.get(job.metadata_key) : null;
    if (!object) throw httpError(404, "READY metadata is unavailable.");
    const metadata = await object.json();
    return json(request, env, publicViewerMetadata(metadata));
  }

  if (path === "/api/worker/jobs/claim" && request.method === "POST") {
    requireWorker(request, env);
    const now = isoNow();
    const lease = new Date(Date.now() + LEASE_MS).toISOString();
    const job = await env.DB.prepare(`
      UPDATE jobs
      SET status = 'PROCESSING', error = NULL, attempts = attempts + 1,
          lease_expires_at = ?, updated_at = ?
      WHERE id = (
        SELECT id FROM jobs
        WHERE status = 'QUEUED' OR (status = 'PROCESSING' AND lease_expires_at < ?)
        ORDER BY created_at ASC LIMIT 1
      )
      AND (status = 'QUEUED' OR (status = 'PROCESSING' AND lease_expires_at < ?))
      RETURNING *
    `).bind(lease, now, now, now).first();
    if (!job) return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    await env.DB.prepare(
      "UPDATE projects SET current_status = 'PROCESSING', updated_at = ? WHERE id = ?",
    ).bind(now, job.project_id).run();
    return json(request, env, {
      jobId: job.id,
      projectId: job.project_id,
      sourceKey: job.source_key,
      sourceSize: job.source_size,
      downloadUrl: await signedObjectURL(request, env, "GET", job.source_key),
      leaseExpiresAt: lease,
      attempt: job.attempts,
    });
  }

  const heartbeat = path.match(/^\/api\/worker\/jobs\/([^/]+)\/heartbeat$/);
  if (heartbeat && request.method === "POST") {
    requireWorker(request, env);
    const lease = new Date(Date.now() + LEASE_MS).toISOString();
    const result = await env.DB.prepare(
      "UPDATE jobs SET lease_expires_at = ?, updated_at = ? WHERE id = ? AND status = 'PROCESSING'",
    ).bind(lease, isoNow(), heartbeat[1]).run();
    if (!result.meta.changes) throw httpError(409, "Job is no longer PROCESSING.");
    return json(request, env, { ok: true, leaseExpiresAt: lease });
  }

  const uploadUrls = path.match(/^\/api\/worker\/jobs\/([^/]+)\/upload-urls$/);
  if (uploadUrls && request.method === "POST") {
    requireWorker(request, env);
    const job = await env.DB.prepare("SELECT * FROM jobs WHERE id = ? AND status = 'PROCESSING'").bind(uploadUrls[1]).first();
    if (!job) throw httpError(409, "Job is not PROCESSING.");
    const keys = jobKeys(job.project_id, job.id);
    return json(request, env, {
      optimizedKey: keys.optimizedKey,
      metadataKey: keys.metadataKey,
      thumbnailKey: keys.thumbnailKey,
      modelUploadUrl: await signedObjectURL(request, env, "PUT", keys.optimizedKey, "model/gltf-binary"),
      metadataUploadUrl: await signedObjectURL(request, env, "PUT", keys.metadataKey, "application/json"),
      thumbnailUploadUrl: await signedObjectURL(request, env, "PUT", keys.thumbnailKey, "image/webp"),
      expiresIn: SIGNED_URL_SECONDS,
    });
  }

  const ready = path.match(/^\/api\/worker\/jobs\/([^/]+)\/ready$/);
  if (ready && request.method === "POST") {
    requireWorker(request, env);
    const body = await parseJSON(request);
    const job = await env.DB.prepare("SELECT * FROM jobs WHERE id = ? AND status = 'PROCESSING'").bind(ready[1]).first();
    if (!job) throw httpError(409, "Job is not PROCESSING.");
    const keys = jobKeys(job.project_id, job.id);
    const thumbnailUploaded = body.thumbnailUploaded === true;
    const [model, metadataObject, thumbnail] = await Promise.all([
      env.MODELS.head(keys.optimizedKey),
      env.MODELS.get(keys.metadataKey),
      thumbnailUploaded ? env.MODELS.head(keys.thumbnailKey) : null,
    ]);
    if (!model || !metadataObject) throw httpError(409, "Uploaded output objects are incomplete.");
    let metadata;
    try {
      metadata = JSON.parse(await metadataObject.text());
    } catch {
      throw httpError(409, "Uploaded metadata is invalid JSON.");
    }
    try {
      assertPublishedArtifactMetadata(metadata);
    } catch (error) {
      throw httpError(409, error.message);
    }
    if (metadata.source?.sha256 !== body.sourceSha || metadata.output?.sha256 !== body.outputSha) {
      throw httpError(409, "Worker SHA values do not match validated metadata.");
    }
    if (Number(metadata.output?.sizeBytes) !== model.size) throw httpError(409, "Uploaded model size does not match metadata.");
    if (thumbnailUploaded && (!thumbnail || thumbnail.size <= 0)) throw httpError(409, "Uploaded thumbnail is unavailable.");
    const now = isoNow();
    await env.DB.batch([
      env.DB.prepare(`
        UPDATE jobs SET status = 'READY', error = NULL, optimized_key = ?, metadata_key = ?, thumbnail_key = ?,
          source_sha = ?, output_sha = ?, output_size = ?, lease_expires_at = NULL, updated_at = ?
        WHERE id = ? AND status = 'PROCESSING'
      `).bind(keys.optimizedKey, keys.metadataKey, thumbnailUploaded ? keys.thumbnailKey : null, body.sourceSha, body.outputSha, model.size, now, job.id),
      env.DB.prepare(
        "UPDATE projects SET current_job_id = ?, current_status = 'READY', updated_at = ? WHERE id = ?",
      ).bind(job.id, now, job.project_id),
    ]);
    return json(request, env, await projectState(env, job.project_id));
  }

  const failed = path.match(/^\/api\/worker\/jobs\/([^/]+)\/failed$/);
  if (failed && request.method === "POST") {
    requireWorker(request, env);
    const body = await parseJSON(request);
    const job = await env.DB.prepare("SELECT project_id FROM jobs WHERE id = ?").bind(failed[1]).first();
    if (!job) throw httpError(404, "Job was not found.");
    const message = String(body.error || "Unknown processing failure").slice(0, 4000);
    const result = await env.DB.prepare(`
      UPDATE jobs SET status = 'FAILED', error = ?, source_sha = COALESCE(?, source_sha),
        lease_expires_at = NULL, updated_at = ? WHERE id = ? AND status = 'PROCESSING'
    `).bind(message, body.sourceSha || null, isoNow(), failed[1]).run();
    if (!result.meta.changes) throw httpError(409, "Job is no longer PROCESSING.");
    await env.DB.prepare(
      "UPDATE projects SET current_status = 'FAILED', updated_at = ? WHERE id = ?",
    ).bind(isoNow(), job.project_id).run();
    return json(request, env, { ok: true, status: "FAILED" });
  }

  throw httpError(404, "Not found.");
}

export default {
  async fetch(request, env) {
    try {
      if (!allowedOrigin(request, env) && request.method !== "GET") throw httpError(403, "Browser origin is not allowed.");
      return await route(request, env);
    } catch (error) {
      const status = Number(error.status) || 500;
      if (status >= 500) console.error(error);
      const message = status >= 500 ? "Internal server error." : (error.message || "Request failed.");
      return json(request, env, { error: message }, status);
    }
  },
};
