import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildCloudFrontend } from "./build-cloud-frontend.mjs";

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: PROJECT_ROOT, shell: false, stdio: "inherit" });
    child.once("error", reject);
    child.once("close", (code) => code === 0 ? resolve() : reject(new Error(`${command} exited with code ${code}.`)));
  });
}

await buildCloudFrontend();
await run(process.execPath, [
  path.join(PROJECT_ROOT, "node_modules", "wrangler", "bin", "wrangler.js"),
  "deploy",
  "--config", "wrangler.frontend.jsonc",
]);
