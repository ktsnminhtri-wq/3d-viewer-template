import { createReadStream } from "node:fs";
import { access, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOST = process.argv.includes("--lan") ? "0.0.0.0" : "127.0.0.1";
const PORT = 8100;
const ROUTES = new Map([
  ["/", ["experimental/ktx2-prototype/index.html", "text/html; charset=utf-8"]],
  ["/vendor/model-viewer.min.js", ["node_modules/@google/model-viewer/dist/model-viewer.min.js", "text/javascript; charset=utf-8"]],
  ["/vendor/basis/basis_transcoder.js", ["node_modules/three/examples/jsm/libs/basis/basis_transcoder.js", "text/javascript; charset=utf-8"]],
  ["/vendor/basis/basis_transcoder.wasm", ["node_modules/three/examples/jsm/libs/basis/basis_transcoder.wasm", "application/wasm"]],
  ["/artifact/heavy-webp.glb", ["experimental/ktx2-prototype/artifact/heavy-webp.glb", "model/gltf-binary"]],
  ["/artifact/heavy-ktx2.glb", ["experimental/ktx2-prototype/artifact/heavy-ktx2.glb", "model/gltf-binary"]],
  ["/artifact/full-report.json", ["experimental/ktx2-prototype/artifact/full-report.json", "application/json; charset=utf-8"]],
]);

function activeIPv4() {
  const candidates = [];
  for (const [interfaceName, addresses] of Object.entries(networkInterfaces())) {
    for (const address of addresses ?? []) {
      if (address.family !== "IPv4" || address.internal) continue;
      const octets = address.address.split(".").map(Number);
      let score = 10;
      if (octets[0] === 192 && octets[1] === 168) score = 300;
      else if (octets[0] === 10) score = 250;
      else if (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) score = 250;
      else if (octets[0] === 100 && octets[1] >= 64 && octets[1] <= 127) score = 50;
      if (/tailscale|vpn|virtual|vethernet|loopback/i.test(interfaceName)) score -= 100;
      candidates.push({ address: address.address, score });
    }
  }
  candidates.sort((left, right) => right.score - left.score);
  return candidates[0]?.address ?? null;
}

const required = [
  "experimental/ktx2-prototype/artifact/heavy-webp.glb",
  "experimental/ktx2-prototype/artifact/heavy-ktx2.glb",
];
await Promise.all(required.map((file) => access(path.join(ROOT, file))));

const server = createServer(async (request, response) => {
  const pathname = new URL(request.url, "http://localhost").pathname;
  const route = ROUTES.get(pathname);
  if (!route) {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Not found");
    return;
  }
  const [relativePath, contentType] = route;
  const filePath = path.join(ROOT, relativePath);
  try {
    const info = await stat(filePath);
    const cacheControl = pathname === "/"
      ? "no-store"
      : "public, max-age=3600, immutable";
    response.writeHead(200, {
      "Content-Type": contentType,
      "Content-Length": info.size,
      "Cache-Control": cacheControl,
      "Access-Control-Allow-Origin": "*",
    });
    if (request.method === "HEAD") response.end();
    else createReadStream(filePath).pipe(response);
  } catch {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Missing prototype artifact");
  }
});

server.listen(PORT, HOST, () => {
  console.info(`WebP: http://localhost:${PORT}/?textureVariant=webp`);
  console.info(`KTX2: http://localhost:${PORT}/?textureVariant=ktx2`);
  if (HOST === "0.0.0.0") {
    const ip = activeIPv4();
    if (ip) {
      console.info(`LAN WebP: http://${ip}:${PORT}/?textureVariant=webp`);
      console.info(`LAN KTX2: http://${ip}:${PORT}/?textureVariant=ktx2`);
    }
  }
  console.info("Press Ctrl+C to stop.");
});
