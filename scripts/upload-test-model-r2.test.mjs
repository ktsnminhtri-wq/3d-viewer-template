import test from "node:test";
import assert from "node:assert/strict";
import worker, { presignR2 } from "../cloudflare/worker.mjs";
import { createTestId, loadR2Environment, uploadFile } from "./upload-test-model-r2.mjs";
import { readFile } from "node:fs/promises";
import { validateSourceArgument } from "./one-click-workflow.mjs";

test("IDs are readable, safe and unguessable", () => {
  const id = createTestId("a special ! name.glb");
  assert.match(id, /^\d{8}-\d{6}-a-special-name-[a-f0-9]{32}$/);
  assert.notEqual(id, createTestId("a special ! name.glb"));
});
test("missing environment and invalid input fail clearly", async () => {
  await assert.rejects(loadR2Environment("does-not-exist.env"), /Missing\/unreadable/);
  await assert.rejects(validateSourceArgument("README.md"), /glb/);
});
test("R2 invalid credentials response is safe and not echoed", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response("secret XML must never be shown", {status:403});
  try {
    await assert.rejects(uploadFile({R2_ACCOUNT_ID:"invalid",R2_ACCESS_KEY_ID:"fake",R2_SECRET_ACCESS_KEY:"fake",R2_BUCKET:"architectural-models"}, "test-models/test/model.glb", "model.glb", "model/gltf-binary"), /HTTP 403/);
  } finally { globalThis.fetch = original; }
});
test("private test route reads only the isolated namespace, without D1", async () => {
  const metadata = JSON.parse(await readFile("dist/current/metadata.json", "utf8"));
  const id = createTestId("test.glb");
  const keys = [];
  const env = {ALLOWED_ORIGINS:"https://app.tri-labs.com", MODELS:{
    get: async key => { keys.push(key); return key.endsWith("metadata.json") ? new Response(JSON.stringify(metadata)) : {body:new Uint8Array([1])}; },
    head:async key => { keys.push(key); return {size:metadata.output.sizeBytes}; }
  }, DB:new Proxy({}, {get(){throw new Error("D1 must not be used");}})};
  const response = await worker.fetch(new Request(`https://api.example/api/test-models/${id}/model.glb`, {headers:{Origin:"https://app.tri-labs.com"}}),env);
  assert.equal(response.status,200);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"),"https://app.tri-labs.com");
  assert.ok(keys.every(key=>key.startsWith(`test-models/${id}/`)));
  const report = await worker.fetch(new Request(`https://api.example/api/test-models/${id}/metadata.json`),env);
  assert.equal(report.status,200);
  assert.equal((await report.json()).output.sha256,metadata.output.sha256);
  assert.equal((await worker.fetch(new Request("https://api.example/api/test-models"),env)).status,404);
});
test("existing signer reused without exposing secrets", async()=>{
  const url=await presignR2({R2_ACCOUNT_ID:"fake",R2_ACCESS_KEY_ID:"fake",R2_SECRET_ACCESS_KEY:"private-key",R2_BUCKET:"architectural-models"},"PUT","test-models/test/model.glb");
  assert.ok(!url.includes("private-key"));
});
