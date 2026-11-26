import { createReadStream } from "node:fs";
import {
  access,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import sharp from "sharp";
import WebSocket from "ws";
import { ENVIRONMENT_PRESETS, readLightingConfig } from "./lighting-config.mjs";

const MODULE_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(MODULE_DIRECTORY, "..");
const DEFAULT_WIDTH = 640;
const DEFAULT_HEIGHT = 400;
const DEFAULT_QUALITY = 82;
const DEFAULT_TIMEOUT_MS = 45_000;
const CDP_TIMEOUT_MS = 10_000;

function debug(message) {
  if (process.env.THUMBNAIL_DEBUG === "true") console.error(`[thumbnail] ${message}`);
}

function elapsed(startedAt) {
  return Math.round(performance.now() - startedAt);
}

async function exists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function findBrowser() {
  const candidates = [
    process.env.THUMBNAIL_BROWSER_PATH,
    process.env.CHROME_PATH,
    process.env.ProgramFiles && path.join(process.env.ProgramFiles, "Google", "Chrome", "Application", "chrome.exe"),
    process.env["ProgramFiles(x86)"] && path.join(process.env["ProgramFiles(x86)"], "Google", "Chrome", "Application", "chrome.exe"),
    process.env.ProgramFiles && path.join(process.env.ProgramFiles, "Microsoft", "Edge", "Application", "msedge.exe"),
    process.env["ProgramFiles(x86)"] && path.join(process.env["ProgramFiles(x86)"], "Microsoft", "Edge", "Application", "msedge.exe"),
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (await exists(candidate)) return candidate;
  }
  throw new Error("Chrome or Edge was not found. Set THUMBNAIL_BROWSER_PATH to a Chromium executable.");
}

function escapeAttribute(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

async function thumbnailHTML() {
  const lighting = await readLightingConfig(PROJECT_ROOT, { create: true });
  const preset = ENVIRONMENT_PRESETS[lighting.environment] || ENVIRONMENT_PRESETS.neutral;
  const environment = preset.image.startsWith("./assets/") ? "/environment" : preset.image;
  const thumbnailExposure = Math.min(lighting.exposure, 1.3);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <style>
    html,body{width:100%;height:100%;margin:0;overflow:hidden;background:#b9bdbb}
    model-viewer{display:block;width:100%;height:100%;background:#b9bdbb;--poster-color:#b9bdbb}
  </style>
  <script type="module" src="/model-viewer.min.js"></script>
</head>
<body>
  <model-viewer id="model" src="/model.glb" alt="" interaction-prompt="none"
    camera-orbit="45deg 65deg auto" camera-target="auto auto auto" field-of-view="30deg"
    environment-image="${escapeAttribute(environment)}" tone-mapping="${escapeAttribute(preset.toneMapping)}"
    exposure="${thumbnailExposure}" shadow-intensity="${lighting.shadowIntensity}"
    shadow-softness="${lighting.shadowSoftness}" orientation="0deg 0deg 0deg"></model-viewer>
  <script>
    window.__THUMBNAIL_STATE__={status:"loading",startedAt:performance.now()};
    const viewer=document.getElementById("model");
    viewer.addEventListener("error",(event)=>{
      window.__THUMBNAIL_STATE__={status:"error",message:event.detail?.type||"model-viewer load error"};
    });
    viewer.addEventListener("load",async()=>{
      await viewer.updateComplete;
      viewer.jumpCameraToGoal();
      await new Promise((resolve)=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      await new Promise((resolve)=>setTimeout(resolve,750));
      const dimensions=viewer.getDimensions();
      const orbit=viewer.getCameraOrbit();
      window.__THUMBNAIL_STATE__={
        status:"ready",
        modelLoadMs:Math.round(performance.now()),
        dimensions:{x:dimensions.x,y:dimensions.y,z:dimensions.z},
        orbit:{theta:orbit.theta,phi:orbit.phi,radius:orbit.radius}
      };
    });
  </script>
</body>
</html>`;
}

function sendFile(request, response, filePath, contentType) {
  stat(filePath).then((details) => {
    response.writeHead(200, {
      "Cache-Control": "no-store",
      "Content-Length": String(details.size),
      "Content-Type": contentType,
    });
    if (request.method === "HEAD") response.end();
    else createReadStream(filePath).pipe(response);
  }).catch(() => {
    response.writeHead(404).end();
  });
}

async function startRenderServer(modelPath) {
  const html = await thumbnailHTML();
  const environmentPath = path.join(PROJECT_ROOT, "assets", "spruit-sunrise-1k-hdr.jpg");
  const modelViewerPath = path.join(PROJECT_ROOT, "node_modules", "@google", "model-viewer", "dist", "model-viewer.min.js");
  await access(modelViewerPath);
  const server = http.createServer((request, response) => {
    const pathname = new URL(request.url, "http://127.0.0.1").pathname;
    if (!(["GET", "HEAD"].includes(request.method))) return response.writeHead(405).end();
    if (pathname === "/") {
      response.writeHead(200, { "Cache-Control": "no-store", "Content-Type": "text/html; charset=utf-8" });
      return response.end(request.method === "HEAD" ? undefined : html);
    }
    if (pathname === "/model.glb") return sendFile(request, response, modelPath, "model/gltf-binary");
    if (pathname === "/model-viewer.min.js") return sendFile(request, response, modelViewerPath, "text/javascript; charset=utf-8");
    if (pathname === "/environment") return sendFile(request, response, environmentPath, "image/jpeg");
    response.writeHead(404).end();
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  return {
    url: `http://127.0.0.1:${address.port}/`,
    close: () => new Promise((resolve) => {
      server.closeAllConnections();
      server.close(resolve);
    }),
  };
}

async function waitForDevTools(profileDirectory, browser, timeoutMs = 12_000) {
  const filePath = path.join(profileDirectory, "DevToolsActivePort");
  const startedAt = performance.now();
  while (elapsed(startedAt) < timeoutMs) {
    if (browser.exitCode !== null) throw new Error(`Headless browser exited before startup (code ${browser.exitCode}).`);
    try {
      const [port] = (await readFile(filePath, "utf8")).trim().split(/\r?\n/);
      if (/^\d+$/.test(port)) return Number(port);
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Timed out while starting headless Chromium.");
}

async function connectCDP(webSocketURL, label) {
  debug(`connecting to Chromium DevTools (${label})`);
  const socket = new WebSocket(webSocketURL);
  await Promise.race([new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", () => reject(new Error(`Could not connect to Chromium DevTools (${label}).`)), { once: true });
  }), new Promise((_, reject) => setTimeout(() => reject(new Error("Chromium DevTools connection timed out.")), CDP_TIMEOUT_MS))]);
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
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  });
  socket.addEventListener("close", () => {
    for (const { reject } of pending.values()) reject(new Error(`Chromium DevTools connection closed (${label}).`));
    pending.clear();
  });
  return {
    send(method, params = {}, timeoutMs = CDP_TIMEOUT_MS) {
      const id = nextId++;
      socket.send(JSON.stringify({ id, method, params }));
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error(`Chromium DevTools command timed out: ${method}`));
        }, timeoutMs);
        pending.set(id, {
          resolve: (value) => { clearTimeout(timer); resolve(value); },
          reject: (error) => { clearTimeout(timer); reject(error); },
        });
      });
    },
    close() { socket.close(); },
  };
}

async function openPage(devToolsPort, url, width, height) {
  const targetResponse = await fetch(`http://127.0.0.1:${devToolsPort}/json/list`);
  if (!targetResponse.ok) throw new Error(`Could not inspect Chromium pages (HTTP ${targetResponse.status}).`);
  const targets = await targetResponse.json();
  const target = targets.find((item) => item.type === "page" && item.webSocketDebuggerUrl);
  if (!target) throw new Error("Chromium did not expose a page target.");
  const cdp = await connectCDP(target.webSocketDebuggerUrl, "page");
  await Promise.all([
    cdp.send("Page.enable"),
    cdp.send("Runtime.enable"),
    cdp.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    }),
  ]);
  await cdp.send("Page.navigate", { url });
  return cdp;
}

async function waitForModel(cdp, timeoutMs) {
  const startedAt = performance.now();
  while (elapsed(startedAt) < timeoutMs) {
    const result = await cdp.send("Runtime.evaluate", {
      expression: "window.__THUMBNAIL_STATE__ || null",
      returnByValue: true,
    }, timeoutMs);
    const state = result.result?.value;
    if (state?.status === "ready") return state;
    if (state?.status === "error") throw new Error(`Thumbnail model load failed: ${state.message}`);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Thumbnail rendering timed out after ${timeoutMs} ms.`);
}

async function capturePNG(cdp) {
  const screenshot = await cdp.send("Page.captureScreenshot", {
    format: "png",
    fromSurface: true,
    captureBeyondViewport: false,
  });
  return Buffer.from(screenshot.data, "base64");
}

async function renderedContentScale(png, width, height) {
  const background = [185, 189, 187];
  const { data, info } = await sharp(png).flatten({ background: "#b9bdbb" }).raw().toBuffer({ resolveWithObject: true });
  const rowCounts = new Uint32Array(info.height);
  for (let y = 0; y < info.height; y += 1) {
    for (let x = 0; x < info.width; x += 1) {
      const offset = (y * info.width + x) * info.channels;
      const difference = Math.max(
        Math.abs(data[offset] - background[0]),
        Math.abs(data[offset + 1] - background[1]),
        Math.abs(data[offset + 2] - background[2]),
      );
      if (difference > 18) rowCounts[y] += 1;
    }
  }
  let minX = info.width;
  let minY = info.height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < info.height; y += 1) {
    if (rowCounts[y] > info.width * 0.85) continue;
    for (let x = 0; x < info.width; x += 1) {
      const offset = (y * info.width + x) * info.channels;
      const difference = Math.max(
        Math.abs(data[offset] - background[0]),
        Math.abs(data[offset + 1] - background[1]),
        Math.abs(data[offset + 2] - background[2]),
      );
      if (difference <= 18) continue;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  if (maxX < minX || maxY < minY) return { scale: 1, bounds: null };
  const bounds = { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
  const scale = Math.max(bounds.width / (width * 0.72), bounds.height / (height * 0.72));
  return { scale: Math.min(1, Math.max(0.35, scale)), bounds };
}

async function stopBrowser(browser) {
  if (!browser || browser.exitCode !== null) return;
  browser.kill();
  await new Promise((resolve) => {
    browser.once("exit", resolve);
    setTimeout(resolve, 3000).unref();
  });
}

export async function generateThumbnail({
  modelPath,
  outputPath,
  width = DEFAULT_WIDTH,
  height = DEFAULT_HEIGHT,
  quality = DEFAULT_QUALITY,
  timeoutMs = Number(process.env.THUMBNAIL_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS,
} = {}) {
  if (process.env.THUMBNAIL_DISABLE === "true") throw new Error("Thumbnail generation is disabled by configuration.");
  if (!modelPath || !outputPath) throw new Error("modelPath and outputPath are required.");
  const resolvedModel = path.resolve(modelPath);
  const resolvedOutput = path.resolve(outputPath);
  await access(resolvedModel);
  await mkdir(path.dirname(resolvedOutput), { recursive: true });

  const totalStartedAt = performance.now();
  const browserPath = await findBrowser();
  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "architectural-thumbnail-"));
  const profileDirectory = path.join(temporaryRoot, "profile");
  const pngPath = path.join(temporaryRoot, "capture.png");
  await mkdir(profileDirectory, { recursive: true });
  const server = await startRenderServer(resolvedModel);
  debug("local render server ready");
  let browser;
  let cdp;
  let browserCDP;
  try {
    const startupStartedAt = performance.now();
    browser = spawn(browserPath, [
      "--headless=new",
      "--disable-background-networking",
      "--disable-default-apps",
      "--disable-extensions",
      "--disable-sync",
      "--hide-scrollbars",
      "--mute-audio",
      "--no-default-browser-check",
      "--no-first-run",
      "--remote-allow-origins=*",
      "--remote-debugging-port=0",
      `--user-data-dir=${profileDirectory}`,
      "about:blank",
    ], { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
    browser.stderr.on("data", (chunk) => debug(`browser: ${String(chunk).trim()}`));
    debug("headless Chromium launched");
    const devToolsPort = await waitForDevTools(profileDirectory, browser);
    debug("Chromium DevTools port ready");
    const browserVersion = await fetch(`http://127.0.0.1:${devToolsPort}/json/version`).then((response) => response.json());
    browserCDP = await connectCDP(browserVersion.webSocketDebuggerUrl, "browser");
    cdp = await openPage(devToolsPort, server.url, width, height);
    debug("thumbnail page opened");
    const renderStartupMs = elapsed(startupStartedAt);
    const modelStartedAt = performance.now();
    const state = await waitForModel(cdp, timeoutMs);
    debug("model-viewer reported ready");
    const modelLoadMs = elapsed(modelStartedAt);

    const screenshotStartedAt = performance.now();
    let png = await capturePNG(cdp);
    const framing = await renderedContentScale(png, width, height);
    if (framing.scale < 0.9 && Number.isFinite(state.orbit?.radius)) {
      const radius = state.orbit.radius * framing.scale;
      await cdp.send("Runtime.evaluate", {
        expression: `(() => { const viewer = document.getElementById("model"); viewer.cameraOrbit = "45deg 65deg ${radius}m"; viewer.jumpCameraToGoal(); })()`,
      });
      await new Promise((resolve) => setTimeout(resolve, 500));
      png = await capturePNG(cdp);
    }
    await writeFile(pngPath, png);
    const screenshotMs = elapsed(screenshotStartedAt);

    const encodingStartedAt = performance.now();
    const image = sharp(pngPath)
      .flatten({ background: "#b9bdbb" })
      .resize({ width, height, fit: "inside", withoutEnlargement: false });
    await image.webp({ quality, effort: 4 }).toFile(resolvedOutput);
    const webpEncodingMs = elapsed(encodingStartedAt);
    const metadata = await sharp(resolvedOutput).metadata();
    const outputStats = await stat(resolvedOutput);

    return {
      width: metadata.width,
      height: metadata.height,
      format: metadata.format,
      quality,
      sizeBytes: outputStats.size,
      renderStartupMs,
      modelLoadMs,
      pageModelLoadMs: state.modelLoadMs,
      modelDimensions: state.dimensions,
      cameraOrbit: state.orbit,
      framingScale: framing.scale,
      initialContentBounds: framing.bounds,
      screenshotMs,
      webpEncodingMs,
      totalMs: elapsed(totalStartedAt),
    };
  } finally {
    cdp?.close();
    await browserCDP?.send("Browser.close").catch(() => {});
    browserCDP?.close();
    await stopBrowser(browser);
    await server.close();
    await rm(temporaryRoot, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 }).catch(() => {});
  }
}

async function runCLI() {
  const modelPath = process.argv[2];
  const outputPath = process.argv[3] || path.join(process.cwd(), "thumbnail.webp");
  if (!modelPath) throw new Error("Usage: node scripts/generate-thumbnail.mjs <model.glb> [thumbnail.webp]");
  const result = await generateThumbnail({ modelPath, outputPath });
  console.info(JSON.stringify(result, null, 2));
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  runCLI().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
