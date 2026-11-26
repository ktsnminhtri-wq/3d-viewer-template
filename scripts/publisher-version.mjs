import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Identifies the publisher code that produced an artifact without depending on
// Git: a hash over the publisher's own modules (its local import closure,
// line endings normalized) plus the installed versions of the packages they
// import. Two artifacts with the same codeSha256 came from the same code.

const MODULE_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(MODULE_DIRECTORY, "..");
// publisher-core and the validator script it runs in a child process by path.
const ENTRIES = ["publisher-core.mjs", "khronos-validator-worker.mjs"];

function importsOf(source) {
  return [...source.matchAll(/\b(?:import\s*\(\s*|(?:import|export)\s+(?:[^;]*?\s+from\s*)?)["']([^"']+)["']/g)]
    .map((match) => match[1]);
}

function packageName(specifier) {
  if (specifier.startsWith("node:")) return null;
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}

let cached = null;

export async function publisherVersion() {
  cached ??= (async () => {
    const files = new Map();
    const packages = new Set();
    const pending = [...ENTRIES];
    while (pending.length) {
      const file = pending.pop();
      if (files.has(file)) continue;
      const source = (await readFile(path.join(MODULE_DIRECTORY, file), "utf8")).replace(/\r\n/g, "\n");
      files.set(file, source);
      for (const specifier of importsOf(source)) {
        if (specifier.startsWith(".")) pending.push(path.posix.normalize(path.posix.join(path.posix.dirname(file), specifier)));
        else if (packageName(specifier)) packages.add(packageName(specifier));
      }
    }
    const lock = JSON.parse(await readFile(path.join(PROJECT_ROOT, "package-lock.json"), "utf8"));
    const dependencies = Object.fromEntries([...packages].sort().map((name) => [name, lock.packages?.[`node_modules/${name}`]?.version ?? null]));
    const hash = createHash("sha256");
    for (const file of [...files.keys()].sort()) hash.update(`${file}\n${files.get(file)}\n`);
    hash.update(JSON.stringify(dependencies));
    return Object.freeze({
      codeSha256: hash.digest("hex"),
      modules: [...files.keys()].sort(),
      dependencies,
    });
  })();
  return cached;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(JSON.stringify(await publisherVersion(), null, 2));
}
