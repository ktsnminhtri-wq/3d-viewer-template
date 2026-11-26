import { spawn } from "node:child_process";
import { createReadStream } from "node:fs";
import { access, readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sha256File } from "./glb-utils.mjs";

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, "..");
const EXPERIMENT_ROOT = path.join(PROJECT_ROOT, "experimental", "large-model-viewer");
const PRODUCTION_FILES = new Set([
  "index.html",
  "styles.css",
  "app.js",
  "instancing-camera.js",
  "viewer-quality.js",
  "sketch.css",
  "sketch-controller.js",
  "sketch-spatial-model.js",
  "lighting-config.json",
]);

function contentType(filePath) {
  return ({
    ".css": "text/css; charset=utf-8",
    ".glb": "model/gltf-binary",
    ".html": "text/html; charset=utf-8",
    ".jpg": "image/jpeg",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".webp": "image/webp",
  })[path.extname(filePath).toLowerCase()] || "application/octet-stream";
}

function safePath(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded === "/" || decoded === "/index.html") {
    return path.join(EXPERIMENT_ROOT, "index.html");
  }
  const relative = decoded.replace(/^\/+/, "").replaceAll("\\", "/");
  if (["app.js", "styles.css"].includes(relative)
    || [
      "artifact/baseline.glb",
      "artifact/instanced.glb",
      "artifact/full-edges.glb",
      "artifact/no-edges.glb",
      "artifact/reduced-edges.glb",
      "artifact/consolidated.glb",
      "artifact/metadata.json",
      "published/model.glb",
      "published/metadata.json",
    ].includes(relative)) {
    return relative.startsWith("published/")
      ? path.join(PROJECT_ROOT, "dist", "current", path.basename(relative))
      : path.join(EXPERIMENT_ROOT, ...relative.split("/"));
  }
  if (relative === "current" || relative === "current/") {
    return path.join(PROJECT_ROOT, "index.html");
  }
  if (relative.startsWith("current/assets/")) {
    const assetRelative = relative.slice("current/".length);
    const resolved = path.resolve(PROJECT_ROOT, assetRelative);
    const assetRoot = `${path.resolve(PROJECT_ROOT, "assets")}${path.sep}`;
    return resolved.startsWith(assetRoot) ? resolved : null;
  }
  if (relative.startsWith("current/")) {
    const productionRelative = relative.slice("current/".length);
    if (PRODUCTION_FILES.has(productionRelative)) return path.join(PROJECT_ROOT, productionRelative);
  }
  return null;
}

function lanAddresses() {
  const output = [];
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family === "IPv4" && !entry.internal) output.push(entry.address);
    }
  }
  return [...new Set(output)].sort();
}

async function verifyArtifacts() {
  const metadataPath = path.join(EXPERIMENT_ROOT, "artifact", "metadata.json");
  let metadata;
  try {
    metadata = JSON.parse(await readFile(metadataPath, "utf8"));
  } catch (error) {
    throw new Error(`Experimental artifact missing. Run experimental:build first. ${error.message}`);
  }
  if (metadata.experimental !== true || metadata.validation?.passed !== true) {
    throw new Error("Experimental metadata does not contain a successful validation result.");
  }
  for (const variant of [
    "baseline",
    "instanced",
    "full-edges",
    "no-edges",
    "reduced-edges",
    "consolidated",
  ]) {
    const filePath = path.join(EXPERIMENT_ROOT, "artifact", `${variant}.glb`);
    await access(filePath);
    if (await sha256File(filePath) !== metadata[variant]?.sha256) {
      throw new Error(`${variant}.glb does not match experimental metadata.`);
    }
  }
  const publishedModelPath = path.join(PROJECT_ROOT, "dist", "current", "model.glb");
  const publishedMetadataPath = path.join(PROJECT_ROOT, "dist", "current", "metadata.json");
  const publishedMetadata = JSON.parse(await readFile(publishedMetadataPath, "utf8"));
  if (publishedMetadata.validation?.passed !== true) {
    throw new Error("dist/current metadata does not contain a successful validation result.");
  }
  if (await sha256File(publishedModelPath) !== publishedMetadata.output?.sha256) {
    throw new Error("dist/current/model.glb does not match its published metadata.");
  }
  return metadata;
}

function openBrowser(url, noOpen) {
  if (noOpen) return;
  const command = process.platform === "win32"
    ? ["rundll32.exe", ["url.dll,FileProtocolHandler", url]]
    : process.platform === "darwin"
      ? ["open", [url]]
      : ["xdg-open", [url]];
  const child = spawn(command[0], command[1], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  child.unref();
}

async function main() {
  const metadata = await verifyArtifacts();
  const host = process.argv.includes("--lan") ? "0.0.0.0" : "127.0.0.1";
  const port = Number(process.env.EXPERIMENTAL_PORT || 8100);
  const server = createServer(async (request, response) => {
    try {
      const filePath = safePath(new URL(request.url, "http://127.0.0.1").pathname);
      if (!filePath) return response.writeHead(404).end("Not found");
      const fileStats = await stat(filePath);
      if (!fileStats.isFile()) return response.writeHead(404).end("Not found");
      response.setHeader("Cache-Control", "no-store");
      response.setHeader("Content-Type", contentType(filePath));
      response.setHeader("Content-Length", String(fileStats.size));
      if (request.method === "HEAD") return response.writeHead(200).end();
      response.writeHead(200);
      createReadStream(filePath).pipe(response);
    } catch (error) {
      response.writeHead(error.code === "ENOENT" ? 404 : 500).end(error.message);
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, resolve);
  });

  const local = `http://localhost:${port}/?variant=instanced&quality=auto`;
  console.info(`\nExperimental artifact: ${metadata.source.name}`);
  console.info(`Local:    ${local}`);
  console.info(`Baseline: http://localhost:${port}/?variant=baseline&quality=auto`);
  console.info(`Full:     http://localhost:${port}/?variant=full-edges&quality=auto`);
  console.info(`No edges: http://localhost:${port}/?variant=no-edges&quality=auto`);
  console.info(`Reduced:  http://localhost:${port}/?variant=reduced-edges&quality=auto`);
  console.info(`Merged:   http://localhost:${port}/?variant=consolidated&quality=auto`);
  console.info(`Published:http://localhost:${port}/?variant=production&quality=auto`);
  console.info(`Current:  http://localhost:${port}/current/?model=../artifact/baseline.glb`);
  if (host === "0.0.0.0") {
    const addresses = lanAddresses();
    if (!addresses.length) {
      console.info(`LAN:      http://<LAPTOP-LAN-IP>:${port}/?variant=instanced&quality=auto`);
    }
    for (const address of addresses) {
      console.info(`LAN:      http://${address}:${port}/?variant=instanced&quality=auto`);
      console.info(`Compare:  http://${address}:${port}/current/?model=../artifact/baseline.glb`);
    }
  }
  console.info("Press Ctrl+C to stop. Production files are read-only in this server.");
  openBrowser(local, process.argv.includes("--no-open"));

  await new Promise((resolve) => {
    process.once("SIGINT", resolve);
    process.once("SIGTERM", resolve);
  });
  await new Promise((resolve) => server.close(resolve));
  console.info("Experimental server stopped. Nothing was deployed.");
}

main().catch((error) => {
  console.error(`\nEXPERIMENTAL PREVIEW STOPPED\n${error.stack ?? error.message}`);
  process.exitCode = 1;
});
