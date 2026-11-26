import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { isPublishedArtifactValid, assertPublishedArtifactMetadata } from "./published-artifact-validation.mjs";

function smallMetadata() {
  return {
    schemaVersion: 3,
    source: { sizeBytes: 128, sha256: "a".repeat(64) },
    output: { sizeBytes: 96, sha256: "b".repeat(64) },
    counts: { renderedTriangles: 12 },
    trianglesBefore: 12,
    trianglesAfter: 12,
    bounds: {
      min: [-1, 0, -1],
      max: [1, 2, 1],
      size: [2, 2, 2],
      center: [0, 1, 0],
    },
    textures: { maxWidth: 64, maxHeight: 64, oversizedCount: 0 },
    optimizationProfile: { maxTextureSize: 2048 },
    validation: { passed: true, warnings: [] },
  };
}

test("accepts the current published heavy metadata despite warnings", async () => {
  const metadata = JSON.parse(await readFile(new URL("../dist/current/metadata.json", import.meta.url), "utf8"));
  assert.equal(metadata.schemaVersion, 3);
  assert.ok(metadata.validation.warnings.length > 0);
  assert.equal(isPublishedArtifactValid(metadata), true);
});

test("accepts valid small-model metadata", () => {
  assert.equal(isPublishedArtifactValid(smallMetadata()), true);
});

test("rejects failed validation status", () => {
  const metadata = smallMetadata();
  metadata.validation.passed = false;
  assert.equal(isPublishedArtifactValid(metadata), false);
});

test("warnings alone do not fail validation", () => {
  const metadata = smallMetadata();
  metadata.validation.warnings = [
    { code: "MOBILE_TEXTURE_MEMORY_HIGH" },
    { code: "NORMAL_STORAGE_COUNT_CHANGED" },
    { code: "POSITION_STORAGE_COUNT_CHANGED" },
    { code: "SOURCE_TEXTURE_RESIZE_REQUIRED" },
    { code: "TRANSPARENCY_IDENTITY_UNVERIFIABLE" },
  ];
  assert.equal(isPublishedArtifactValid(metadata), true);
});

test("rejects missing validation result", () => {
  const metadata = smallMetadata();
  delete metadata.validation;
  assert.equal(isPublishedArtifactValid(metadata), false);
});

test("rejects explicit Khronos, geometry, and texture failures", () => {
  const khronosFailure = smallMetadata();
  khronosFailure.validation.khronos = { passed: false };
  assert.equal(isPublishedArtifactValid(khronosFailure), false);

  const triangleMismatch = smallMetadata();
  triangleMismatch.trianglesAfter += 1;
  assert.equal(isPublishedArtifactValid(triangleMismatch), false);

  const positionMismatch = smallMetadata();
  positionMismatch.validation.referencedPositionBefore = 10;
  positionMismatch.validation.referencedPositionAfter = 9;
  assert.equal(isPublishedArtifactValid(positionMismatch), false);

  const normalMismatch = smallMetadata();
  normalMismatch.validation.referencedNormalCountBefore = 10;
  normalMismatch.validation.referencedNormalCountAfter = 9;
  assert.equal(isPublishedArtifactValid(normalMismatch), false);

  const uvMismatch = smallMetadata();
  uvMismatch.validation.referencedTexcoordBefore = 10;
  uvMismatch.validation.referencedTexcoordAfter = 9;
  assert.equal(isPublishedArtifactValid(uvMismatch), false);

  const materialMismatch = smallMetadata();
  materialMismatch.validation.materialCoreSignaturesBefore = ["a", "b"];
  materialMismatch.validation.materialCoreSignaturesAfter = ["a"];
  assert.equal(isPublishedArtifactValid(materialMismatch), false);

  const boundsMismatch = smallMetadata();
  boundsMismatch.validation.boundsBefore = { center: [0, 1, 0] };
  boundsMismatch.validation.boundsAfter = { center: [0, 1.1, 0] };
  assert.equal(isPublishedArtifactValid(boundsMismatch), false);

  const textureDecodeFailure = smallMetadata();
  textureDecodeFailure.textures.invalidTexturePayloadCount = 1;
  assert.equal(isPublishedArtifactValid(textureDecodeFailure), false);

  const oversizedTexture = smallMetadata();
  oversizedTexture.textures.oversizedCount = 1;
  assert.equal(isPublishedArtifactValid(oversizedTexture), false);

  assert.throws(() => assertPublishedArtifactMetadata(oversizedTexture), /oversized textures/);
});
