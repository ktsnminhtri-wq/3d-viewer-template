import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import os from "node:os";
import WebSocket from "ws";

// UI fixtures only: no claim of real Clerk login or model render.
const projectId = "11111111-1111-4111-8111-111111111111";
const project = { projectId, projectName: "Dự án thử nghiệm", status: "READY", ready: true,
  currentJobId: "22222222-2222-4222-8222-222222222222", updatedAt: "2026-10-02T07:00:00Z", sourceFilename: "small.glb" };
const fixture = `const signedIn = {status: 'signed-in', user: {id: 'user_A', label: 'architect@example.com'}};
window.CloudAuth = { init: async (base, callback) => { window.__authState = callback; callback({ status: 'checking' }); if (sessionStorage.getItem('fixture-login')) callback(signedIn); },
token: async () => 'fixture-session', signIn: () => { sessionStorage.setItem('fixture-login','yes'); window.__authState(signedIn); },
signOut: async () => {sessionStorage.removeItem('fixture-login'); window.__authState({status: 'signed-out'});} };`;
const files = new Set(["cloud.html", "cloud.css", "cloud-app.js"]);
const server = createServer(async (request, response) => {
  const pathname = new URL(request.url, "http://localhost").pathname;
  if (pathname === "/cloud-config.js") {
    response.setHeader("Content-Type", "text/javascript"); response.end("window.CLOUD_MVP_CONFIG = {apiBaseUrl: location.origin, viewerPath: './viewer.html'};"); return;
  }
  if (pathname === "/cloud-auth.js") { response.setHeader("Content-Type", "text/javascript"); response.end(fixture); return; }
  if (pathname.startsWith("/api/")) {
    response.setHeader("Content-Type", "application/json");
    if (pathname === "/api/projects") { await new Promise(resolve => setTimeout(resolve, 100)); response.end(JSON.stringify({ projects: [project] })); return; }
    if (pathname === `/api/projects/${projectId}/manage`) { response.end(JSON.stringify(project)); return; }
    if (pathname === "/api/projects/list") { response.end(JSON.stringify({ projects: [] })); return; }
    response.writeHead(404); response.end('{}'); return;
  }
  const name = pathname.slice(1);
  if (!files.has(name)) { response.writeHead(404); response.end(); return; }
  response.setHeader("Content-Type", name.endsWith("css") ? "text/css" : name.endsWith("js") ? "text/javascript" : "text/html");
  response.end(await readFile(new URL(`../${name}`, import.meta.url)));
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const profile = await mkdtemp(path.join(os.tmpdir(), "cloud-shell-test-"));
const output = new URL("../.wrangler/auth-ui/", import.meta.url);
await mkdir(output, { recursive: true });
const executable = process.env.THUMBNAIL_BROWSER_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const child = spawn(executable, ["--headless=new", "--disable-gpu", "--disable-extensions", "--disable-background-networking", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "about:blank"], { stdio: "ignore", windowsHide: true });
let socket;
let spawnError;
child.once("error", error => { spawnError = error; });
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const report = [];
try {
  let port;
  for (let index = 0; index < 100; index++) {
    if (spawnError) throw spawnError;
    try { port = (await readFile(path.join(profile, "DevToolsActivePort"), "utf8")).split("\n")[0]; break; } catch { await delay(100); }
  }
  if (!port) throw new Error("Headless Chrome did not start.");
  const tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket = new WebSocket(tabs.find(tab => tab.type === "page").webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.once("open", resolve); socket.once("error", reject); });
  let id = 0;
  const pending = new Map();
  socket.on("message", raw => {
    const message = JSON.parse(raw); const entry = pending.get(message.id);
    if (!entry) return;
    clearTimeout(entry.timer); pending.delete(message.id);
    message.error ? entry.reject(new Error(message.error.message)) : entry.resolve(message.result);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const key = ++id;
    const timer = setTimeout(() => { pending.delete(key); reject(new Error(`CDP timeout: ${method}`)); }, 30000);
    pending.set(key, { resolve, reject, timer }); socket.send(JSON.stringify({ id: key, method, params }));
  });
  const evaluate = async expression => {
    const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  const waitFor = async expression => {
    for (let index = 0; index < 100; index++) { if (await evaluate(expression)) return; await delay(50); }
    throw new Error(`UI condition failed: ${expression}`);
  };
  for (const [width, height] of [[1280, 800], [800, 1280], [360, 800]]) {
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width === 360 });
    await send("Page.navigate", { url: `${base}/cloud.html` });
    await waitFor("typeof window.__authState === 'function'");
    assert.equal(await evaluate("document.querySelector('#dashboardView').hidden && document.querySelector('#detailView').hidden && document.querySelector('#projectList').children.length === 0"), true);
    await evaluate("window.__authState({status:'signed-out'})");
    assert.equal(await evaluate("!document.querySelector('#signInButton').hidden && document.querySelector('#createProjectButton').hidden"), true);
    await evaluate("document.querySelector('#signInButton').click()");
    await waitFor("document.querySelector('#projectList').children.length === 1");
    assert.equal(await evaluate("document.querySelector('#currentUser').textContent"), "architect@example.com");
    assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth"), true);
    const screenshot = await send("Page.captureScreenshot", { format: "png" });
    await writeFile(new URL(`dashboard-${width}.png`, output), Buffer.from(screenshot.data, "base64"));
    await evaluate("document.querySelector('.card-link').click()");
    await waitFor("!document.querySelector('#detailView').hidden && document.querySelector('#detailTitle').textContent === 'Dự án thử nghiệm'");
    assert.equal(await evaluate("!document.querySelector('#uploadButton').hidden && !document.querySelector('#openViewerLink').hidden"), true);
    assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth"), true);
    await evaluate("document.querySelector('#signOutButton').click()");
    assert.equal(await evaluate("document.querySelector('#dashboardView').hidden && document.querySelector('#detailView').hidden && document.querySelector('#projectList').children.length === 0"), true);
    await evaluate("window.__authState({status:'error', message:'Fixture auth error'})");
    assert.equal(await evaluate("document.querySelector('#authMessage').textContent === 'Fixture auth error' && !document.querySelector('#authRetryButton').hidden"), true);
    await evaluate("history.replaceState(null,'','/cloud.html'); window.__authState({status:'signed-in',user:{id:'user_A',label:'A'}}); window.__authState({status:'signed-out'});");
    await delay(200);
    assert.equal(await evaluate("document.querySelector('#dashboardView').hidden && document.querySelector('#projectList').children.length === 0"), true);
    report.push({ width, height, states: ["checking", "signed-out", "signed-in", "detail", "sign-out", "auth-error", "stale-response"], passed: true });
  }
  await writeFile(new URL("report.json", output), JSON.stringify({ provider: "fixture", realClerkLogin: false, results: report }, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally { socket?.close(); child.kill(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
