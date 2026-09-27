import { copyFile, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MODULE_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(MODULE_DIRECTORY, "..");
const OUTPUT_DIRECTORY = path.join(PROJECT_ROOT, "dist", "cloud-pages");
const EXPECTED_OUTPUT = path.resolve(PROJECT_ROOT, "dist", "cloud-pages");
const API_BASE_URL = "https://architectural-model-cloud-mvp.kts-nguyentri.workers.dev";

const PUBLIC_FILES = [
  "styles.css",
  "app.js",
  "instancing-camera.js",
  "viewer-quality.js",
  "sketch.css",
  "sketch-controller.js",
  "sketch-spatial-model.js",
  "lighting-config.json",
  "cloud.html",
  "cloud.css",
  "cloud-app.js",
  "view.html",
  "view-project.js",
  "assets/spruit-sunrise-1k-hdr.jpg",
];

async function copy(relativeSource, relativeDestination = relativeSource) {
  const source = path.join(PROJECT_ROOT, relativeSource);
  const destination = path.join(OUTPUT_DIRECTORY, relativeDestination);
  await mkdir(path.dirname(destination), { recursive: true });
  await copyFile(source, destination);
}

export async function buildCloudFrontend() {
  if (path.resolve(OUTPUT_DIRECTORY) !== EXPECTED_OUTPUT || path.dirname(EXPECTED_OUTPUT) !== path.join(PROJECT_ROOT, "dist")) {
    throw new Error("Refusing to build outside dist/cloud-pages.");
  }
  await rm(OUTPUT_DIRECTORY, { recursive: true, force: true });
  await mkdir(OUTPUT_DIRECTORY, { recursive: true });
  await Promise.all(PUBLIC_FILES.map((file) => copy(file)));
  await copy("cloud.html", "index.html");
  await copy("index.html", "viewer.html");
  await writeFile(path.join(OUTPUT_DIRECTORY, "cloud-config.js"), [
    "// Public production configuration. No secrets belong in this file.",
    "window.CLOUD_MVP_CONFIG = Object.freeze({",
    `  apiBaseUrl: ${JSON.stringify(API_BASE_URL)},`,
    '  viewerPath: "./viewer.html",',
    "});",
    "",
  ].join("\n"), "utf8");
  await writeFile(path.join(OUTPUT_DIRECTORY, "_headers"), [
    "/*",
    "  X-Content-Type-Options: nosniff",
    "  Referrer-Policy: strict-origin-when-cross-origin",
    "  Permissions-Policy: camera=(), microphone=(), geolocation=()",
    "",
    "/*.html",
    "  Cache-Control: no-cache",
    "",
    "/cloud-config.js",
    "  Cache-Control: no-cache",
    "",
  ].join("\n"), "utf8");
  console.info(`Cloud frontend bundle ready: ${OUTPUT_DIRECTORY}`);
  console.info(`Files: ${PUBLIC_FILES.length + 4}; model/source GLB files included: 0`);
  return OUTPUT_DIRECTORY;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await buildCloudFrontend();
}
