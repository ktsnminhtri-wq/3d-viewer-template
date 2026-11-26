import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdir, mkdtemp } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import os from "node:os";
import WebSocket from "ws";

// Test suite for Create Project Dialog Dismissal and Creation
let createdProjects = [];
let apiCallCount = 0;
let apiDelayMs = 0;

const initialProject = {
  projectId: "11111111-1111-4111-8111-111111111111",
  projectName: "Existing Villa",
  status: "READY",
  ready: true,
  currentJobId: "job-1",
  updatedAt: "2026-10-18T10:00:00Z",
  sourceFilename: "villa.glb",
  sourceSize: 1024 * 1024
};

const fixtureAuth = `const signedIn = {status: 'signed-in', user: {id: 'user_A', label: 'architect@example.com'}};
window.CloudAuth = {
  init: async (base, callback) => { window.__authState = callback; callback(signedIn); },
  token: async () => 'fixture-session',
  signIn: () => {},
  signOut: async () => {}
};`;

const files = new Set(["cloud.html", "cloud.css", "cloud-app.js"]);
const server = createServer(async (request, response) => {
  const url = new URL(request.url, "http://localhost");
  const pathname = url.pathname;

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
    if (pathname === "/api/projects" && request.method === "GET") {
      response.end(JSON.stringify({ projects: [initialProject, ...createdProjects] }));
      return;
    }
    if (pathname === "/api/projects" && request.method === "POST") {
      apiCallCount++;
      let body = "";
      for await (const chunk of request) body += chunk;
      const parsed = JSON.parse(body);
      if (apiDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, apiDelayMs));
      }
      const newId = `new-proj-${Date.now()}-${apiCallCount}`;
      const newProj = {
        projectId: newId,
        projectName: parsed.name,
        status: null,
        ready: false,
        currentJobId: null,
        updatedAt: new Date().toISOString(),
        sourceFilename: null
      };
      createdProjects.push(newProj);
      response.writeHead(201);
      response.end(JSON.stringify(newProj));
      return;
    }
    if (pathname.startsWith("/api/projects/") && pathname.endsWith("/manage")) {
      const id = pathname.split("/")[3];
      const found = [initialProject, ...createdProjects].find((p) => p.projectId === id) || initialProject;
      response.end(JSON.stringify(found));
      return;
    }
    if (pathname === "/api/projects/list") {
      response.end(JSON.stringify({ projects: [] }));
      return;
    }
    response.writeHead(404);
    response.end("{}");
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
const profile = await mkdtemp(path.join(os.tmpdir(), "dialog-test-"));
const executable = process.env.THUMBNAIL_BROWSER_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const child = spawn(executable, [
  "--headless=new",
  "--disable-gpu",
  "--disable-extensions",
  "--disable-background-networking",
  "--remote-debugging-port=0",
  `--user-data-dir=${profile}`,
  "--no-first-run",
  "about:blank"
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

  console.log("=== Testing Create Project Dialog Dismissal ===");

  for (const [width, height, isMobile] of [[1280, 800, false], [360, 800, true]]) {
    console.log(`\n--- Viewport ${width}x${height} (Mobile: ${isMobile}) ---`);
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: isMobile });
    await send("Page.navigate", { url: `${base}/cloud.html` });
    await waitFor("document.querySelector('#createProjectButton') && !document.querySelector('#createProjectButton').hidden");

    // Test 1: Open -> Close (X) button -> Dismissed, no project created, input cleared
    console.log("Test 1: Dismiss via Close (X) button");
    const preCount1 = apiCallCount;
    await evaluate("document.querySelector('#createProjectButton').click()");
    await waitFor("document.querySelector('#createDialog').open");
    assert.equal(await evaluate("document.querySelector('#createDialog').open"), true);
    assert.equal(await evaluate("document.querySelector('#projectNameInput').value"), "");
    
    // Type something, then click X
    await evaluate("document.querySelector('#projectNameInput').value = 'Temporary Draft'");
    await evaluate("document.querySelector('#closeCreateDialogButton').click()");
    await waitFor("!document.querySelector('#createDialog').open");
    assert.equal(await evaluate("document.querySelector('#createDialog').open"), false);
    assert.equal(apiCallCount, preCount1, "No API request should be made on X dismissal");
    assert.equal(await evaluate("document.activeElement.id"), "createProjectButton", "Focus restored to trigger button");

    // Test 2: Reopen -> verify input is clean, then Cancel -> Dismissed, no project created
    console.log("Test 2: Dismiss via Cancel button with clean input verification");
    await evaluate("document.querySelector('#createProjectButton').click()");
    await waitFor("document.querySelector('#createDialog').open");
    assert.equal(await evaluate("document.querySelector('#projectNameInput').value"), "", "Input cleared on reopen");
    
    await evaluate("document.querySelector('#projectNameInput').value = 'Unwanted Project Name'");
    await evaluate("document.querySelector('#cancelCreateButton').click()");
    await waitFor("!document.querySelector('#createDialog').open");
    assert.equal(await evaluate("document.querySelector('#createDialog').open"), false);
    assert.equal(apiCallCount, preCount1, "No API request on Cancel");
    assert.equal(await evaluate("document.activeElement.id"), "createProjectButton", "Focus restored to trigger button");

    // Test 3: Open -> Escape key -> Dismissed, no project created
    console.log("Test 3: Dismiss via Escape key");
    await evaluate("document.querySelector('#createProjectButton').click()");
    await waitFor("document.querySelector('#createDialog').open");
    assert.equal(await evaluate("document.querySelector('#projectNameInput').value"), "");

    // Dispatch Escape keyboard event
    await send("Input.dispatchKeyEvent", { type: "rawKeyDown", windowsVirtualKeyCode: 27, code: "Escape", key: "Escape" });
    await send("Input.dispatchKeyEvent", { type: "keyUp", windowsVirtualKeyCode: 27, code: "Escape", key: "Escape" });
    await waitFor("!document.querySelector('#createDialog').open");
    assert.equal(await evaluate("document.querySelector('#createDialog').open"), false);
    assert.equal(apiCallCount, preCount1, "No API request on Escape");
    assert.equal(await evaluate("document.activeElement.id"), "createProjectButton", "Focus restored to trigger button");

    // Test 4: Open -> Click outside (backdrop) -> Dismissed, no project created
    console.log("Test 4: Dismiss via backdrop click");
    await evaluate("document.querySelector('#createProjectButton').click()");
    await waitFor("document.querySelector('#createDialog').open");

    // Dispatch click on backdrop: (x=10, y=10) is well outside min(440px) centered dialog
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x: 10, y: 10, button: "left", clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: 10, y: 10, button: "left", clickCount: 1 });
    await waitFor("!document.querySelector('#createDialog').open");
    assert.equal(await evaluate("document.querySelector('#createDialog').open"), false);
    assert.equal(apiCallCount, preCount1, "No API request on backdrop click");
    assert.equal(await evaluate("document.activeElement.id"), "createProjectButton", "Focus restored to trigger button");

    // Test 5: Open -> Click INSIDE modal -> Dialog stays open
    console.log("Test 5: Click inside modal does not dismiss");
    await evaluate("document.querySelector('#createProjectButton').click()");
    await waitFor("document.querySelector('#createDialog').open");
    
    // Click heading or form area
    await evaluate("document.querySelector('#createProjectForm h2').click()");
    await delay(100);
    assert.equal(await evaluate("document.querySelector('#createDialog').open"), true, "Dialog must stay open on internal clicks");

    // Dismiss cleanly
    await evaluate("document.querySelector('#closeCreateDialogButton').click()");
    await waitFor("!document.querySelector('#createDialog').open");

    // Test 6: Open -> enter valid name -> Create -> project created exactly once
    console.log("Test 6: Valid creation creates project exactly once and navigates");
    const preCountCreate = apiCallCount;
    await evaluate("document.querySelector('#createProjectButton').click()");
    await waitFor("document.querySelector('#createDialog').open");
    await evaluate("document.querySelector('#projectNameInput').value = 'Test Valid Project'");
    await evaluate("document.querySelector('#confirmCreateButton').click()");
    await waitFor("!document.querySelector('#createDialog').open");
    await waitFor("!document.querySelector('#detailView').hidden");
    assert.equal(apiCallCount, preCountCreate + 1, "API called exactly once");
    assert.equal(await evaluate("document.querySelector('#detailTitle').textContent"), "Test Valid Project");

    // Navigate back to dashboard for next round
    await evaluate("document.querySelector('#backButton').click()");
    await waitFor("!document.querySelector('#dashboardView').hidden");

    // Test 7: Duplicate submission prevention during in-flight create request
    console.log("Test 7: In-flight request blocks duplicate submission & dismissal");
    apiDelayMs = 400; // artificial delay to inspect in-flight state
    await evaluate("document.querySelector('#createProjectButton').click()");
    await waitFor("document.querySelector('#createDialog').open");
    await evaluate("document.querySelector('#projectNameInput').value = 'Slow Creation Project'");
    
    const preCountSlow = apiCallCount;
    await evaluate("document.querySelector('#confirmCreateButton').click()");
    
    // Immediately check in-flight state: buttons must be disabled
    assert.equal(await evaluate("document.querySelector('#confirmCreateButton').disabled"), true);
    assert.equal(await evaluate("document.querySelector('#cancelCreateButton').disabled"), true);
    assert.equal(await evaluate("document.querySelector('#closeCreateDialogButton').disabled"), true);
    
    // Attempt dismissal during in-flight: should be ignored
    await evaluate("document.querySelector('#cancelCreateButton').click()");
    await evaluate("document.querySelector('#closeCreateDialogButton').click()");
    assert.equal(await evaluate("document.querySelector('#createDialog').open"), true, "Dialog remains open while request is in-flight");

    // Wait for in-flight create to finish
    await waitFor("!document.querySelector('#createDialog').open");
    assert.equal(apiCallCount, preCountSlow + 1, "Exactly one project created despite duplicate clicks");
    apiDelayMs = 0;

    // Navigate back
    await evaluate("document.querySelector('#backButton').click()");
    await waitFor("!document.querySelector('#dashboardView').hidden");
  }

  console.log("\n>>> ALL CREATE PROJECT DIALOG TESTS PASSED! <<<");
} finally {
  socket?.close();
  child.kill();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}
