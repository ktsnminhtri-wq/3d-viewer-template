import test from "node:test";
import assert from "node:assert/strict";
import { publisherVersion } from "./publisher-version.mjs";

test("publisher version covers the publisher modules and their packages", async () => {
  const version = await publisherVersion();
  assert.match(version.codeSha256, /^[0-9a-f]{64}$/);
  for (const module of ["publisher-core.mjs", "optimize-model.mjs", "validate-model.mjs", "merge-static-triangles.mjs", "khronos-validator-worker.mjs"]) {
    assert.ok(version.modules.includes(module), `${module} is part of the publisher version`);
  }
  assert.ok(!version.modules.includes("cloud-worker.mjs"), "callers of the publisher are not part of its version");
  assert.match(version.dependencies["@gltf-transform/core"] ?? "", /^\d+\.\d+\.\d+/);
  assert.match(version.dependencies["gltf-validator"] ?? "", /^\d+\.\d+\.\d+/);
  assert.equal((await publisherVersion()).codeSha256, version.codeSha256);
});
