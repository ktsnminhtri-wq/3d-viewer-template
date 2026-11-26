import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { generateKeyPairSync, sign, createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import worker from "../cloudflare/worker.mjs";

// Real SQL + real SDK signature verification. No auth bypass exists in production.
const sql = new DatabaseSync(":memory:");
sql.exec("PRAGMA foreign_keys = ON");
for (const migration of ["0001_jobs", "0002_project_dashboard", "0003_job_thumbnails", "0004_account_ownership", "0005_review"]) {
  if (migration === "0004_account_ownership") {
    sql.exec(`INSERT INTO projects (id, edit_token_hash, created_at, name, current_job_id)
      VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'existing-hash', '2026-01-01', 'Existing READY', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
      INSERT INTO jobs (id, project_id, source_key, status, optimized_key, metadata_key, thumbnail_key, created_at, updated_at)
      VALUES ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'private/source.glb', 'READY', 'existing/model.glb', 'existing/metadata.json', 'existing/thumbnail.webp', '2026-01-01', '2026-01-01');`);
  }
  sql.exec(await readFile(new URL(`../cloudflare/migrations/${migration}.sql`, import.meta.url), "utf8"));
}
const DB = {
  prepare(query) {
    let values = [];
    return {
      bind(...args) { values = args; return this; },
      async first() { return sql.prepare(query).get(...values) ?? null; },
      async all() { return { results: sql.prepare(query).all(...values) }; },
      async run() { return { meta: sql.prepare(query).run(...values) }; },
    };
  },
  async batch(statements) {
    sql.exec("BEGIN");
    try { const results = []; for (const statement of statements) results.push(await statement.run()); sql.exec("COMMIT"); return results; }
    catch (error) { sql.exec("ROLLBACK"); throw error; }
  },
};
const objects = new Map();
const MODELS = {
  async put(key, body, options) {
    const bytes = new Uint8Array(await new Response(body).arrayBuffer());
    objects.set(key, { bytes, type: options?.httpMetadata?.contentType || "application/octet-stream" });
  },
  async head(key) { const item = objects.get(key); return item ? { size: item.bytes.length } : null; },
  async get(key) {
    const item = objects.get(key);
    return item ? { size: item.bytes.length, body: item.bytes, httpEtag: '"fixture"',
      writeHttpMetadata(headers) { headers.set("Content-Type", item.type); },
      text: async () => new TextDecoder().decode(item.bytes),
      json: async () => JSON.parse(new TextDecoder().decode(item.bytes)),
    } : null;
  },
};
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const issuer = "https://ownership-test.clerk.accounts.dev";
const origin = "http://localhost:8000";
const env = { DB, MODELS, DEV_MODE: "true", CLOUD_WORKER_TOKEN: "test-worker-credential",
  CLERK_JWT_KEY: publicKey.export({ type: "spki", format: "pem" }), CLERK_ISSUER: issuer,
  CLERK_AUTHORIZED_PARTIES: origin, ALLOWED_ORIGINS: origin };
function jwt(user = "A", session = "one", extra = {}) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT", kid: "test-key" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({ iss: issuer, sub: `user_${user}`, sid: `sess_${session}`,
    azp: origin, iat: now, nbf: now - 1, exp: now + 120, ...extra })).toString("base64url");
  const input = `${header}.${payload}`;
  return `${input}.${sign("RSA-SHA256", Buffer.from(input), privateKey).toString("base64url")}`;
}
async function call(path, { method = "GET", token, legacy, body, headers = {} } = {}) {
  const request = new Request(`http://localhost:8787${path}`, { method,
    headers: { Origin: origin, ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(legacy ? { "X-Project-Token": legacy } : {}), ...(body ? { "Content-Type": "application/json" } : {}), ...headers },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const response = await worker.fetch(request, env);
  const content = response.headers.get("Content-Type") || "";
  return { status: response.status, body: content.includes("json") ? await response.json() : await response.arrayBuffer(), headers: response.headers };
}
const sha = value => createHash("sha256").update(value).digest("hex");
const a = jwt(); const b = jwt("B");
let project;

test("additive ownership migration preserves existing READY project/job/token/artifact pointers", () => {
  const row = sql.prepare("SELECT * FROM projects WHERE id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'").get();
  assert.equal(row.owner_user_id, null); assert.equal(row.edit_token_hash, "existing-hash");
  assert.equal(row.current_job_id, "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
  const job = sql.prepare("SELECT * FROM jobs WHERE id = ?").get(row.current_job_id);
  assert.equal(job.status, "READY"); assert.equal(job.optimized_key, "existing/model.glb");
  assert.equal(job.thumbnail_key, "existing/thumbnail.webp"); assert.equal(job.metadata_key, "existing/metadata.json");
});

test("signed-out private listing/create/session denied; auth configuration fails closed", async () => {
  for (const [path, method] of [["/api/projects", "GET"], ["/api/projects", "POST"], ["/api/projects/list", "POST"], ["/api/auth/session", "GET"]]) {
    assert.equal((await call(path, { method, body: method === "POST" ? {} : undefined })).status, 401);
  }
  const response = await worker.fetch(new Request("http://localhost:8787/api/projects", { headers: { Authorization: `Bearer ${a}` } }), { ...env, CLERK_JWT_KEY: "" });
  assert.equal(response.status, 503);
});

test("SDK rejects tampered/expired/wrong issuer/party/pending/machine tokens", async () => {
  const invalid = [a.slice(0, -6) + "AAAAAA", jwt("A", "one", { exp: 1 }), jwt("A", "one", { iss: "https://other.clerk.accounts.dev" }),
    jwt("A", "one", { azp: "https://evil.example" }), jwt("A", "one", { azp: null }),
    jwt("A", "one", { sts: "pending" }), jwt("A", "one", { sid: null }), env.CLOUD_WORKER_TOKEN];
  for (const token of invalid) assert.equal((await call("/api/projects", { token })).status, 401);
  assert.equal((await call("/api/projects", { token: a, headers: { Origin: "https://evil.example" } })).status, 401);
  assert.equal((await call("/api/auth/session", { token: a })).body.user.id, "user_A");
});

test("creation ignores forged ownership; second session discovers same project without localStorage", async () => {
  const created = await call("/api/projects", { method: "POST", token: a, body: { name: "Account A", owner_user_id: "user_B" } });
  assert.equal(created.status, 201); project = created.body.projectId;
  assert.equal(created.body.editToken, undefined);
  const row = sql.prepare("SELECT owner_user_id FROM projects WHERE id = ?").get(project);
  assert.equal(row.owner_user_id, `${issuer}|user_A`);
  const otherDevice = await call("/api/projects", { token: jwt("A", "second-device") });
  assert.deepEqual(otherDevice.body.projects.map(p => p.projectId), [project]);
  assert.deepEqual((await call("/api/projects", { token: b })).body.projects, []);
});

test("different user cannot manage/upload/queue; legacy tokens cannot override account ownership", async () => {
  for (const path of ["manage", "uploads", "queue"]) {
    assert.equal((await call(`/api/projects/${project}/${path}`, { method: path === "manage" ? "GET" : "POST", token: b, legacy: "any", body: path === "manage" ? undefined : {} })).status, 403);
  }
  assert.equal((await call(`/api/projects/${project}/uploads`, { method: "POST", legacy: "any", body: {} })).status, 401);
});

test("legacy claim requires login + correct token; old data intact; later token-only access denied", async () => {
  const id = crypto.randomUUID(); const legacy = "legacy-secret";
  sql.prepare("INSERT INTO projects(id, edit_token_hash, created_at, name) VALUES (?, ?, ?, ?)").run(id, sha(legacy), "2026-01-01", "Legacy");
  assert.equal((await call(`/api/projects/${id}/claim`, { method: "POST", legacy })).status, 401);
  assert.equal((await call(`/api/projects/${id}/claim`, { method: "POST", token: a })).status, 403);
  assert.equal((await call(`/api/projects/${id}/claim`, { method: "POST", token: a, legacy: "wrong" })).status, 403);
  // Legacy capability still works before claim (invalid payload reaches filename validation).
  assert.equal((await call(`/api/projects/${id}/uploads`, { method: "POST", legacy, body: {} })).status, 400);
  const listed = await call("/api/projects/list", { method: "POST", token: a, body: { projects: [{ projectId: id, editToken: legacy }] } });
  assert.equal(listed.body.projects.length, 1);
  assert.equal((await call(`/api/projects/${id}/claim`, { method: "POST", token: a, legacy })).status, 200);
  assert.equal((await call(`/api/projects/${id}/claim`, { method: "POST", token: a, legacy })).status, 200);
  assert.equal((await call(`/api/projects/${id}/claim`, { method: "POST", token: b, legacy })).status, 403);
  assert.equal((await call(`/api/projects/${id}/uploads`, { method: "POST", legacy, body: {} })).status, 401);
  assert.equal((await call("/api/projects/list", { method: "POST", token: b, body: { projects: [{ projectId: id, editToken: legacy }] } })).body.projects.length, 0);
  const row = sql.prepare("SELECT * FROM projects WHERE id = ?").get(id);
  assert.equal(row.name, "Legacy"); assert.equal(row.edit_token_hash, sha(legacy)); assert.equal(row.created_at, "2026-01-01");
});

test("two simultaneous legacy claims produce exactly one owner", async () => {
  const id = crypto.randomUUID(); const legacy = "contested-legacy-secret";
  sql.prepare("INSERT INTO projects(id, edit_token_hash, created_at, name) VALUES (?, ?, ?, ?)").run(id, sha(legacy), "2026-01-01", "Contested");
  const responses = await Promise.all([a, b].map(token => call(`/api/projects/${id}/claim`, { method: "POST", token, legacy })));
  assert.equal(responses.filter(r => r.status === 200).length, 1);
  assert.ok(responses.some(r => [403, 409].includes(r.status)));
});

async function uploadAndQueue(bytes) {
  const upload = await call(`/api/projects/${project}/uploads`, { method: "POST", token: a, body: { filename: "fixture.glb" } });
  assert.equal(upload.status, 201);
  const put = await worker.fetch(new Request(upload.body.uploadUrl, { method: "PUT", body: bytes }), env);
  assert.equal(put.status, 201);
  const queue = await call(`/api/projects/${project}/queue`, { method: "POST", token: a, body: { jobId: upload.body.jobId, filename: "fixture.glb" } });
  assert.equal(queue.status, 201); assert.equal(queue.body.status, "QUEUED");
  const claim = await call("/api/worker/jobs/claim", { method: "POST", token: env.CLOUD_WORKER_TOKEN });
  assert.equal(claim.status, 200); assert.equal(claim.body.jobId, upload.body.jobId);
  assert.equal((await call(`/api/projects/${project}/manage`, { token: a })).body.status, "PROCESSING");
  return upload.body.jobId;
}

test("upload/READY/public share and sanitized metadata; worker credentials independent of user auth", async () => {
  const bytes = new Uint8Array(256);
  const job = await uploadAndQueue(bytes);
  const urls = await call(`/api/worker/jobs/${job}/upload-urls`, { method: "POST", token: env.CLOUD_WORKER_TOKEN });
  const metadata = { schemaVersion: 3, validation: { passed: true, warnings: ["C:\\private\\source.glb"] },
    source: { sizeBytes: bytes.length, sha256: sha(bytes), path: "C:\\private\\source.glb" },
    output: { sizeBytes: bytes.length, sha256: sha(bytes) }, counts: { renderedTriangles: 0, drawCalls: 2 },
    bounds: { min: [0, 0, 0], max: [1, 1, 1], size: [1, 1, 1], center: [0.5, 0.5, 0.5], cameraTarget: [0.5, 0.5, 0.5] },
    textures: { oversizedCount: 0, maxWidth: 0, maxHeight: 0, estimatedGPUBytesRGBA8WithMipmaps: 100 },
    ownerEmail: "private@example.com", workerToken: "private-secret" };
  for (const [url, content] of [[urls.body.modelUploadUrl, bytes], [urls.body.metadataUploadUrl, JSON.stringify(metadata)], [urls.body.thumbnailUploadUrl, new Uint8Array([1, 2, 3])]]) {
    assert.equal((await worker.fetch(new Request(url, { method: "PUT", body: content }), env)).status, 201);
  }
  const ready = await call(`/api/worker/jobs/${job}/ready`, { method: "POST", token: env.CLOUD_WORKER_TOKEN,
    body: { sourceSha: sha(bytes), outputSha: sha(bytes), thumbnailUploaded: true } });
  assert.equal(ready.status, 200); assert.equal(ready.body.ready, true);
  const publicState = await call(`/api/projects/${project}`);
  assert.deepEqual(Object.keys(publicState.body).sort(), ["currentJobId", "projectId", "projectName", "ready"]);
  assert.equal((await call(`/api/projects/${project}/model`)).status, 200);
  assert.equal((await call(`/api/projects/${project}/model?v=${job}`)).status, 200);
  assert.equal((await call(`/api/projects/${project}/model?v=${crypto.randomUUID()}`)).status, 409);
  assert.equal((await call(`/api/projects/${project}/thumbnail/${job}`)).status, 200);
  const publicMetadata = await call(`/api/projects/${project}/metadata.json`);
  assert.equal(publicMetadata.status, 200);
  assert.equal((await call(`/api/projects/${project}/metadata.json?v=${job}`)).status, 200);
  assert.equal((await call(`/api/projects/${project}/metadata.json?v=${crypto.randomUUID()}`)).status, 409);
  assert.equal(publicMetadata.body.schemaVersion, 3);
  assert.equal(publicMetadata.body.validation.passed, true);
  assert.deepEqual(publicMetadata.body.bounds, metadata.bounds);
  assert.equal(publicMetadata.body.textures.estimatedGPUBytesRGBA8WithMipmaps, 100);
  assert.ok(!JSON.stringify(publicMetadata.body).includes("private"));
  assert.equal((await call("/api/worker/jobs/claim", { method: "POST", token: a })).status, 401);
});

test("larger replacement FAILED preserves old READY model/thumbnail, other account still denied", async () => {
  const previous = sql.prepare("SELECT current_job_id FROM projects WHERE id = ?").get(project).current_job_id;
  const job = await uploadAndQueue(new Uint8Array(1024 * 1024));
  const failed = await call(`/api/worker/jobs/${job}/failed`, { method: "POST", token: env.CLOUD_WORKER_TOKEN, body: { error: "fixture failure" } });
  assert.equal(failed.status, 200);
  const state = await call(`/api/projects/${project}/manage`, { token: a });
  assert.equal(state.body.status, "FAILED"); assert.equal(state.body.ready, true);
  assert.equal(state.body.currentJobId, previous); assert.equal(state.body.thumbnailVersion, previous);
  assert.equal((await call(`/api/projects/${project}/model`)).status, 200);
  assert.equal((await call(`/api/projects/${project}/thumbnail/${previous}`)).status, 200);
  assert.equal((await call(`/api/projects/${project}/uploads`, { method: "POST", token: b, body: { filename: "new.glb" } })).status, 403);
});

test('review access, synchronization, revision safety and concurrent status updates', async () => {
  const base = `/api/projects/${project}`;
  const revision = sql.prepare('SELECT current_job_id FROM projects WHERE id = ?').get(project).current_job_id;
  const id = crypto.randomUUID();
  const comment = { id, revision, position:{x:1,y:2,z:3}, arrow:true, text:'<script>test</script>' };
  assert.equal((await call(`${base}/comments`)).status, 401);
  assert.equal((await call(`${base}/comments`, {token:b})).status, 403);
  assert.equal((await call(`${base}/reviewers`, {method:'POST',token:b,body:{action:'grant',subject:'user_B'}})).status, 403);
  assert.equal((await call(`${base}/reviewers`, {method:'POST',token:a,body:{action:'grant',subject:'user_B'}})).status, 200);
  assert.equal((await call(`${base}/comments`, {method:'POST',token:a,body:comment})).status, 200);
  assert.equal((await call(`${base}/comments`, {method:'POST',token:a,body:comment})).status, 409);
  let seen = (await call(`${base}/comments`, {token:b})).body.comments[0];
  assert.deepEqual(seen.anchor.position, comment.position); assert.equal(seen.author, 'user_A');
  assert.equal((await call(`${base}/comments/${id}/replies`, {method:'POST',token:b,body:{id:crypto.randomUUID(),text:'Reply'}})).status, 200);
  seen = (await call(`${base}/comments`, {token:a})).body.comments[0]; assert.equal(seen.replies[0].author, 'user_B');
  assert.equal((await call(`${base}/comments/${id}`, {method:'POST',token:b,body:{resolved:true,version:1}})).status, 200);
  assert.equal((await call(`${base}/comments/${id}`, {method:'POST',token:a,body:{resolved:false,version:1}})).status, 409);
  sql.prepare('UPDATE projects SET current_job_id = ? WHERE id = ?').run(crypto.randomUUID(),project);
  assert.equal((await call(`${base}/comments`, {token:a})).body.comments[0].anchor.validity, 'requires_review');
  assert.equal((await call(`${base}/comments`, {method:'POST',token:b,body:{...comment,id:crypto.randomUUID()}})).status, 400);
  assert.equal((await call(`${base}/reviewers`, {method:'POST',token:a,body:{action:'revoke',subject:'user_B'}})).status, 200);
  assert.equal((await call(`${base}/comments`, {token:b})).status, 403);
});

test('revoked reviewer cannot create comments or restore access', async () => {
  const base = `/api/projects/${project}`;
  const revision = sql.prepare('SELECT current_job_id FROM projects WHERE id = ?').get(project).current_job_id;
  assert.equal((await call(`${base}/comments`, {method:'POST',token:b,body:{id:crypto.randomUUID(),revision,position:{x:1,y:2,z:3},arrow:false,text:'Denied'}})).status, 403);
  assert.equal((await call(`${base}/reviewers`, {method:'POST',token:b,body:{action:'grant',subject:'user_B'}})).status, 403);
});
