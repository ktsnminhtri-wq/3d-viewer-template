import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import os from "node:os";
import WebSocket from "ws";

// Isolated UI verification fixture demonstrating all project card states:
// Ready, Processing, No Model, Failed
const projects = [
  {
    projectId: "11111111-1111-4111-8111-111111111111",
    projectName: "Villa Pine Hill",
    status: "READY",
    ready: true,
    currentJobId: "job-1",
    updatedAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    sourceFilename: "villa_forest_v4.glb",
    sourceSize: 14.2 * 1024 * 1024,
    outputSize: 14.2 * 1024 * 1024,
  },
  {
    projectId: "22222222-2222-4222-8222-222222222222",
    projectName: "Lakefront Pavilion",
    status: "READY",
    ready: true,
    currentJobId: "job-2",
    updatedAt: new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
    sourceFilename: "pavilion_scandic.glb",
    sourceSize: 28.5 * 1024 * 1024,
    outputSize: 28.5 * 1024 * 1024,
  },
  {
    projectId: "33333333-3333-4333-8333-333333333333",
    projectName: "Travertine Gallery",
    status: "READY",
    ready: true,
    currentJobId: "job-3",
    updatedAt: new Date(Date.now() - 48 * 3600 * 1000).toISOString(),
    sourceFilename: "monolith_gallery.glb",
    sourceSize: 42.1 * 1024 * 1024,
    outputSize: 42.1 * 1024 * 1024,
  },
  {
    projectId: "44444444-4444-4444-8444-444444444444",
    projectName: "Brutalist Civic Center",
    status: "PROCESSING",
    ready: false,
    currentJobId: null,
    updatedAt: new Date(Date.now() - 15 * 60 * 1000).toISOString(),
    sourceFilename: "civic_center_lod.glb",
    sourceSize: 19.8 * 1024 * 1024,
  },
  {
    projectId: "55555555-5555-4555-8555-555555555555",
    projectName: "Studio Exhibition Room",
    status: null,
    ready: false,
    currentJobId: null,
    updatedAt: new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString(),
    sourceFilename: null,
  },
  {
    projectId: "66666666-6666-4666-8666-666666666666",
    projectName: "Harbor Pavilion",
    status: "FAILED",
    ready: false,
    currentJobId: null,
    updatedAt: new Date(Date.now() - 5 * 24 * 3600 * 1000).toISOString(),
    sourceFilename: "harbor_model_v1.glb",
  },
];

const fixtureAuth = `const signedIn = {status: 'signed-in', user: {id: 'user_stitch', label: 'architect@3dlab.design'}};
window.CloudAuth = {
  init: async (base, callback) => { window.__authState = callback; callback(signedIn); },
  token: async () => 'fixture-session',
  signIn: () => {},
  signOut: async () => {}
};`;

const files = new Set(["cloud.html", "cloud.css", "cloud-app.js"]);
const server = createServer(async (request, response) => {
  const pathname = new URL(request.url, "http://localhost").pathname;
  if (pathname === "/cloud-config.js") {
    response.setHeader("Content-Type", "text/javascript");
    response.end("window.CLOUD_MVP_CONFIG = {apiBaseUrl: location.origin, viewerPath: './viewer.html'};");
    return;
  }
  if (pathname === "/cloud-auth.js") {
    response.setHeader("Content-Type", "text/javascript");
    response.end(fixtureAuth);
    return;
  }
  if (pathname.startsWith("/api/")) {
    response.setHeader("Content-Type", "application/json");
    if (pathname === "/api/projects") {
      response.end(JSON.stringify({ projects }));
      return;
    }
    if (pathname === "/api/projects/list") {
      response.end(JSON.stringify({ projects: [] }));
      return;
    }
    response.writeHead(404);
    response.end('{}');
    return;
  }
  const name = pathname.slice(1);
  if (!files.has(name)) {
    response.writeHead(404);
    response.end();
    return;
  }
  response.setHeader("Content-Type", name.endsWith("css") ? "text/css" : name.endsWith("js") ? "text/javascript" : "text/html");
  response.end(await readFile(new URL(`../${name}`, import.meta.url)));
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const profile = await mkdtemp(path.join(os.tmpdir(), "gallery-ui-test-"));
const output = new URL("../.wrangler/auth-ui/", import.meta.url);
await mkdir(output, { recursive: true });

const executable = process.env.THUMBNAIL_BROWSER_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const child = spawn(executable, [
  "--headless=new",
  "--disable-gpu",
  "--disable-extensions",
  "--disable-background-networking",
  "--remote-debugging-port=0",
  `--user-data-dir=${profile}`,
  "--no-first-run",
  "about:blank",
], { stdio: "ignore", windowsHide: true });

let socket;
let spawnError;
child.once("error", (error) => { spawnError = error; });
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

try {
  let port;
  for (let index = 0; index < 100; index++) {
    if (spawnError) throw spawnError;
    try {
      port = (await readFile(path.join(profile, "DevToolsActivePort"), "utf8")).split("\n")[0];
      break;
    } catch {
      await delay(100);
    }
  }
  if (!port) throw new Error("Headless Chrome did not start.");
  const tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket = new WebSocket(tabs.find((tab) => tab.type === "page").webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.once("open", resolve);
    socket.once("error", reject);
  });

  let id = 0;
  const pending = new Map();
  socket.on("message", (raw) => {
    const message = JSON.parse(raw);
    const entry = pending.get(message.id);
    if (!entry) return;
    clearTimeout(entry.timer);
    pending.delete(message.id);
    message.error ? entry.reject(new Error(message.error.message)) : entry.resolve(message.result);
  });

  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const key = ++id;
    const timer = setTimeout(() => {
      pending.delete(key);
      reject(new Error(`CDP timeout: ${method}`));
    }, 30000);
    pending.set(key, { resolve, reject, timer });
    socket.send(JSON.stringify({ id: key, method, params }));
  });

  const evaluate = async (expression) => {
    const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };

  const waitFor = async (expression) => {
    for (let index = 0; index < 100; index++) {
      if (await evaluate(expression)) return;
      await delay(50);
    }
    throw new Error(`UI condition failed: ${expression}`);
  };

  // 1. Desktop Viewport (1280x800) - Full Gallery with all 4 states
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: `${base}/cloud.html` });
  await waitFor("document.querySelector('#projectList').children.length === 6");
  assert.equal(await evaluate("document.querySelector('#projectCountBadge').textContent"), "6 models");
  assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth"), true);
  const desktopShot = await send("Page.captureScreenshot", { format: "png" });
  await writeFile(new URL("gallery-desktop-all-states.png", output), Buffer.from(desktopShot.data, "base64"));
  console.log("Captured: gallery-desktop-all-states.png");

  // 2. Search filtering verification
  await evaluate(`{
    const input = document.querySelector('#projectSearchInput');
    input.value = 'pavilion';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }`);
  await waitFor("document.querySelector('#projectList').children.length === 2");
  assert.equal(await evaluate("document.querySelector('#projectCountBadge').textContent"), "2 models");
  const searchShot = await send("Page.captureScreenshot", { format: "png" });
  await writeFile(new URL("gallery-search-filtered.png", output), Buffer.from(searchShot.data, "base64"));
  console.log("Captured: gallery-search-filtered.png");

  // Reset search
  await evaluate(`{
    const input = document.querySelector('#projectSearchInput');
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }`);
  await waitFor("document.querySelector('#projectList').children.length === 6");

  // 3. Tablet Viewport (800x1000)
  await send("Emulation.setDeviceMetricsOverride", { width: 800, height: 1000, deviceScaleFactor: 1, mobile: false });
  assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth"), true);
  const tabletShot = await send("Page.captureScreenshot", { format: "png" });
  await writeFile(new URL("gallery-tablet-all-states.png", output), Buffer.from(tabletShot.data, "base64"));
  console.log("Captured: gallery-tablet-all-states.png");

  // 4. Mobile Viewport (360x800)
  await send("Emulation.setDeviceMetricsOverride", { width: 360, height: 800, deviceScaleFactor: 1, mobile: true });
  assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth"), true);
  const mobileShot = await send("Page.captureScreenshot", { format: "png" });
  await writeFile(new URL("gallery-mobile-all-states.png", output), Buffer.from(mobileShot.data, "base64"));
  console.log("Captured: gallery-mobile-all-states.png");

  console.log("All UI gallery verification states PASS!");
} finally {
  socket?.close();
  child.kill();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}
