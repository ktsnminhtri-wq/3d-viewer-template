import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../cloud-auth.js", import.meta.url), "utf8");
const tick = () => new Promise(resolve => setImmediate(resolve));
function setup({ configured = true, fetchSession = async () => ({ ok: true, json: async () => ({ user: { id: "user_A" } }) }) } = {}) {
  const states = []; const scripts = []; let listener;
  const session = { id: "sess_A", getToken: async () => "fixture" };
  const user = { id: "user_A", primaryEmailAddress: { emailAddress: "a@example.com" } };
  const clerk = {
    user, session, load: async () => {},
    addListener(callback) { listener = callback; callback({ user: this.user, session: this.session }); },
    async signOut() { this.user = null; this.session = null; listener({ user: null, session: null }); },
    openSignIn() {},
  };
  const window = { CLOUD_MVP_CONFIG: { clerkPublishableKey: configured ? `pk_test_${Buffer.from('test.clerk.accounts.dev$').toString('base64')}` : "" }, Clerk: clerk, __internal_ClerkUICtor: {} };
  const context = vm.createContext({ window, atob, setTimeout, clearTimeout,
    location: { href: "http://localhost:8000/cloud.html" }, fetch: fetchSession,
    document: { createElement: () => ({ dataset: {} }), head: { append(script) { scripts.push(script); queueMicrotask(() => script.onload()); } } },
  });
  vm.runInContext(source, context);
  return { auth: window.CloudAuth, states, scripts, clerk, init: () => window.CloudAuth.init("http://localhost:8787", state => states.push(state)), notify: () => listener({ user: clerk.user, session: clerk.session }) };
}
test("auth adapter loads provider scripts, verifies session, persists SDK identity and avoids refresh flashes", async () => {
  const harness = setup(); await harness.init(); await tick();
  assert.deepEqual(harness.states.map(s => s.status), ["checking", "signed-in"]);
  assert.equal(harness.states.at(-1).user.label, "a@example.com");
  assert.equal(harness.scripts.length, 2);
  assert.ok(harness.scripts.every(s => s.src.startsWith("https://test.clerk.accounts.dev/")));
  harness.notify(); await tick();
  assert.equal(harness.states.length, 2);
  assert.equal(await harness.auth.token(), "fixture");
  await harness.auth.signOut();
  assert.equal(harness.states.at(-1).status, "signed-out");
  await assert.rejects(harness.auth.token());
});
test("missing configuration and API session errors never open private state", async () => {
  const missing = setup({ configured: false }); await assert.rejects(missing.init());
  assert.equal(missing.scripts.length, 0);
  const failed = setup({ fetchSession: async () => ({ ok: false }) }); await failed.init(); await tick();
  assert.deepEqual(failed.states.map(s => s.status), ["checking", "error"]);
  await assert.rejects(failed.auth.token());
});
test("session confirmation or token resolution after logout cannot restore identity", async () => {
  let resolveSession;
  const pending = setup({ fetchSession: () => new Promise(resolve => { resolveSession = resolve; }) });
  await pending.init(); await pending.auth.signOut();
  resolveSession({ ok: true, json: async () => ({ user: { id: "user_A" } }) }); await tick();
  assert.equal(pending.states.at(-1).status, "signed-out");
  assert.ok(!pending.states.some(s => s.status === "signed-in"));
  const token = setup(); await token.init(); await tick();
  let resolveToken;
  token.clerk.session.getToken = () => new Promise(resolve => { resolveToken = resolve; });
  const retrieval = token.auth.token(); await token.auth.signOut(); resolveToken("old-token");
  await assert.rejects(retrieval);
});
