import { access, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import sharp from "sharp";
import WebSocket from "ws";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUTPUT = path.join(ROOT, "experimental", "ktx2-prototype", "artifact", "runtime");
const BASE_URL = "http://127.0.0.1:8100/";
const TIMEOUT_MS = 180_000;

const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function exists(filePath) {
  try { await access(filePath); return true; } catch { return false; }
}

async function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    process.env.ProgramFiles && path.join(process.env.ProgramFiles, "Google", "Chrome", "Application", "chrome.exe"),
    process.env["ProgramFiles(x86)"] && path.join(process.env["ProgramFiles(x86)"], "Google", "Chrome", "Application", "chrome.exe"),
    process.env.ProgramFiles && path.join(process.env.ProgramFiles, "Microsoft", "Edge", "Application", "msedge.exe"),
  ].filter(Boolean);
  for (const candidate of candidates) if (await exists(candidate)) return candidate;
  throw new Error("Chrome/Edge not found. Set CHROME_PATH.");
}

async function waitForFile(filePath, processHandle, timeoutMs = 15_000) {
  const started = performance.now();
  while (performance.now() - started < timeoutMs) {
    if (processHandle.exitCode !== null) throw new Error(`Chromium exited early (${processHandle.exitCode}).`);
    try { return (await readFile(filePath, "utf8")).trim(); } catch {}
    await delay(100);
  }
  throw new Error("Timed out waiting for Chromium DevTools.");
}

async function connect(url) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  let nextId = 1;
  const pending = new Map();
  socket.addEventListener("message", async (event) => {
    const raw = typeof event.data === "string"
      ? event.data
      : typeof event.data?.text === "function"
        ? await event.data.text()
        : Buffer.from(event.data).toString("utf8");
    const message = JSON.parse(raw);
    if (!message.id || !pending.has(message.id)) return;
    const item = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) item.reject(new Error(message.error.message));
    else item.resolve(message.result);
  });
  return {
    send(method, params = {}, timeoutMs = 20_000) {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error(`CDP timeout: ${method}`));
        }, timeoutMs);
        pending.set(id, {
          resolve: (value) => { clearTimeout(timer); resolve(value); },
          reject: (error) => { clearTimeout(timer); reject(error); },
        });
        socket.send(JSON.stringify({ id, method, params }));
      });
    },
    close() { socket.close(); },
  };
}

async function waitForServer(server) {
  const started = performance.now();
  while (performance.now() - started < 15_000) {
    if (server.exitCode !== null) throw new Error(`Prototype server exited (${server.exitCode}).`);
    try {
      const response = await fetch(BASE_URL);
      if (response.ok) return;
    } catch {}
    await delay(150);
  }
  throw new Error("Prototype server did not start.");
}

async function pageTarget(port) {
  const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json());
  const page = targets.find((target) => target.type === "page" && target.webSocketDebuggerUrl);
  if (!page) throw new Error("Chromium page target not found.");
  return connect(page.webSocketDebuggerUrl);
}

async function navigateAndMeasure(cdp, variant, phase) {
  const url = `${BASE_URL}?textureVariant=${variant}`;
  await cdp.send("Page.navigate", { url });
  const started = performance.now();
  while (performance.now() - started < TIMEOUT_MS) {
    const result = await cdp.send("Runtime.evaluate", {
      expression: "window.__KTX2_TEST__ || null",
      returnByValue: true,
    });
    const state = result.result?.value;
    if (state?.status === "error") throw new Error(`${variant} ${phase}: ${state.message}`);
    if (state?.status === "ready") {
      await cdp.send("Runtime.evaluate", {
        expression: "document.querySelector('aside').style.display='none'",
      });
      await delay(500);
      const screenshot = await cdp.send("Page.captureScreenshot", {
        format: "png",
        fromSurface: true,
        captureBeyondViewport: false,
      }, 60_000);
      await writeFile(path.join(OUTPUT, `${variant}-${phase}.png`), Buffer.from(screenshot.data, "base64"));
      return state;
    }
    await delay(250);
  }
  throw new Error(`${variant} ${phase} timed out after ${TIMEOUT_MS} ms.`);
}

async function runVariant(browserPath, variant) {
  const temporary = await mkdtemp(path.join(os.tmpdir(), `ktx2-${variant}-`));
  const profile = path.join(temporary, "profile");
  const browser = spawn(browserPath, [
    "--headless=new",
    ...(process.env.KTX2_BENCHMARK_SOFTWARE === "true"
      ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
      : []),
    "--disable-background-networking",
    "--disable-default-apps",
    "--disable-extensions",
    "--disable-sync",
    "--no-default-browser-check",
    "--no-first-run",
    "--remote-allow-origins=*",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "about:blank",
  ], { stdio: "ignore", windowsHide: true });
  let cdp;
  try {
    const [port] = (await waitForFile(path.join(profile, "DevToolsActivePort"), browser)).split(/\r?\n/);
    cdp = await pageTarget(Number(port));
    await Promise.all([
      cdp.send("Page.enable"),
      cdp.send("Runtime.enable"),
      cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }),
    ]);
    const cold = await navigateAndMeasure(cdp, variant, "cold");
    const warm = await navigateAndMeasure(cdp, variant, "warm");
    return { cold, warm };
  } finally {
    cdp?.close();
    browser.kill();
    await rm(temporary, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 }).catch(() => {});
  }
}

async function imageDifference(leftPath, rightPath) {
  const [leftStats, rightStats] = await Promise.all([sharp(leftPath).stats(), sharp(rightPath).stats()]);
  const maximumStandardDeviation = Math.max(
    ...leftStats.channels.slice(0, 3).map((channel) => channel.stdev),
    ...rightStats.channels.slice(0, 3).map((channel) => channel.stdev),
  );
  if (maximumStandardDeviation < 0.5) {
    return {
      valid: false,
      reason: "Headless Chromium reported the model visible but Page.captureScreenshot returned only the flat WebGL background.",
    };
  }
  const left = await sharp(leftPath).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const right = await sharp(rightPath).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (left.data.length !== right.data.length) throw new Error("Screenshot dimensions differ.");
  let absolute = 0;
  let squared = 0;
  let maximum = 0;
  for (let index = 0; index < left.data.length; index += 1) {
    const difference = Math.abs(left.data[index] - right.data[index]);
    absolute += difference;
    squared += difference * difference;
    maximum = Math.max(maximum, difference);
  }
  return {
    valid: true,
    meanAbsoluteError: absolute / left.data.length,
    rootMeanSquareError: Math.sqrt(squared / left.data.length),
    maximumChannelDifference: maximum,
  };
}

await mkdir(OUTPUT, { recursive: true });
const server = spawn(process.execPath, [path.join(ROOT, "scripts", "ktx2-prototype-server.mjs")], {
  cwd: ROOT,
  stdio: ["ignore", "pipe", "pipe"],
  windowsHide: true,
});
try {
  await waitForServer(server);
  const browser = await findBrowser();
  console.info("Benchmarking WebP cold/warm...");
  const webp = await runVariant(browser, "webp");
  console.info("Benchmarking KTX2 cold/warm...");
  const ktx2 = await runVariant(browser, "ktx2");
  const visualDifference = await imageDifference(
    path.join(OUTPUT, "webp-cold.png"),
    path.join(OUTPUT, "ktx2-cold.png"),
  );
  const report = {
    createdAt: new Date().toISOString(),
    browser,
    rendererMode: process.env.KTX2_BENCHMARK_SOFTWARE === "true" ? "SwiftShader" : "hardware-default",
    note: "Cold and repeat-load runs use a fresh browser profile per variant. Resource Timing determines whether the repeat was actually served from cache.",
    webp,
    ktx2,
    cacheObservations: {
      webpModelCacheHit: webp.warm.resources.find((entry) => entry.name === "heavy-webp.glb")?.transferBytes === 0,
      ktx2ModelCacheHit: ktx2.warm.resources.find((entry) => entry.name === "heavy-ktx2.glb")?.transferBytes === 0,
      ktx2TranscoderCacheHit: ktx2.warm.resources
        .filter((entry) => entry.name.startsWith("basis_transcoder"))
        .every((entry) => entry.transferBytes === 0),
    },
    visualDifference,
  };
  await writeFile(path.join(OUTPUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  console.info(JSON.stringify(report, null, 2));
} finally {
  server.kill();
}
