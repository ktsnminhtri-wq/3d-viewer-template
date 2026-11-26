const SUPPORTED_SCHEMA_VERSIONS = new Set([2, 3]);

function fail(message) {
  throw new Error(`Published artifact metadata is invalid: ${message}`);
}

function finiteVector(value, label) {
  if (!Array.isArray(value) || value.length !== 3 || !value.every(Number.isFinite)) {
    fail(`${label} must contain three finite numbers.`);
  }
}

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.keys(value).sort().map((key) => [key, stableValue(value[key])]),
  );
}

function validateOptionalComparison(validation, beforeKey, afterKey, label) {
  if (validation[beforeKey] === undefined && validation[afterKey] === undefined) return;
  if (validation[beforeKey] === undefined || validation[afterKey] === undefined) {
    fail(`${label} comparison is incomplete.`);
  }
  if (JSON.stringify(stableValue(validation[beforeKey]))
    !== JSON.stringify(stableValue(validation[afterKey]))) {
    fail(`${label} changed during validation.`);
  }
}

export function assertPublishedArtifactMetadata(metadata) {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    fail("metadata must be an object.");
  }
  if (!SUPPORTED_SCHEMA_VERSIONS.has(metadata.schemaVersion)) {
    fail(`unsupported schemaVersion ${String(metadata.schemaVersion)}.`);
  }

  const validation = metadata.validation;
  if (!validation || typeof validation !== "object" || Array.isArray(validation)) {
    fail("validation result is missing.");
  }
  if (validation.passed !== true) fail("validation.passed must be true.");
  if (validation.failures !== undefined
    && (!Array.isArray(validation.failures) || validation.failures.length > 0)) {
    fail("validation contains failures.");
  }
  for (const result of [validation.khronos, validation.khronosResult, validation.khronosValidation]) {
    if (result?.passed === false || result?.valid === false
      || ["failed", "failure", "error", "invalid"].includes(String(result?.status ?? "").toLowerCase())) {
      fail("Khronos validation failed.");
    }
    if (Array.isArray(result?.errors) && result.errors.length > 0) {
      fail("Khronos validation reports errors.");
    }
  }
  const textureErrors = validation.invalidTextureCount ?? validation.invalidTextureDecodeCount
    ?? metadata.textures?.invalidTexturePayloadCount ?? metadata.textures?.invalidTextureCount ?? 0;
  if (!Number.isSafeInteger(textureErrors) || textureErrors !== 0) {
    fail("texture validation reports an invalid or undecodable texture.");
  }

  validateOptionalComparison(validation, "trianglesBefore", "trianglesAfter", "rendered triangle count");
  validateOptionalComparison(validation, "referencedPositionBefore", "referencedPositionAfter", "referenced POSITION count");
  validateOptionalComparison(validation, "referencedPositionCountBefore", "referencedPositionCountAfter", "referenced POSITION count");
  validateOptionalComparison(validation, "referencedNormalBefore", "referencedNormalAfter", "referenced NORMAL count");
  validateOptionalComparison(validation, "referencedNormalCountBefore", "referencedNormalCountAfter", "referenced NORMAL count");
  validateOptionalComparison(validation, "referencedUvBefore", "referencedUvAfter", "referenced UV count");
  validateOptionalComparison(validation, "referencedUvCountBefore", "referencedUvCountAfter", "referenced UV count");
  validateOptionalComparison(validation, "referencedTexcoordBefore", "referencedTexcoordAfter", "referenced UV count");
  validateOptionalComparison(validation, "materialCoreBefore", "materialCoreAfter", "material core");
  validateOptionalComparison(validation, "materialCoreSignaturesBefore", "materialCoreSignaturesAfter", "material core");
  validateOptionalComparison(validation, "boundsBefore", "boundsAfter", "bounds");

  const output = metadata.output;
  if (!output || !Number.isSafeInteger(output.sizeBytes) || output.sizeBytes <= 0) {
    fail("output.sizeBytes must be a positive safe integer.");
  }
  if (!/^[a-f\d]{64}$/i.test(output.sha256 ?? "")) fail("output.sha256 is missing or invalid.");

  const source = metadata.source;
  if (!source || !Number.isSafeInteger(source.sizeBytes) || source.sizeBytes <= 0
    || !/^[a-f\d]{64}$/i.test(source.sha256 ?? "")) {
    fail("source identity is missing or invalid.");
  }

  const counts = metadata.counts;
  if (!counts || !Number.isSafeInteger(counts.renderedTriangles) || counts.renderedTriangles < 0) {
    fail("counts.renderedTriangles is missing or invalid.");
  }
  if (metadata.trianglesAfter !== undefined && metadata.trianglesAfter !== counts.renderedTriangles) {
    fail("counts.renderedTriangles does not match trianglesAfter.");
  }
  if (metadata.trianglesBefore !== undefined && metadata.trianglesBefore !== counts.renderedTriangles) {
    fail("rendered triangle count changed.");
  }

  const bounds = metadata.bounds;
  if (!bounds || typeof bounds !== "object") fail("bounds are missing.");
  finiteVector(bounds.min, "bounds.min");
  finiteVector(bounds.max, "bounds.max");
  finiteVector(bounds.size, "bounds.size");
  finiteVector(bounds.center, "bounds.center");
  for (let axis = 0; axis < 3; axis += 1) {
    if (bounds.max[axis] < bounds.min[axis]
      || Math.abs(bounds.max[axis] - bounds.min[axis] - bounds.size[axis]) > 1e-5
      || Math.abs((bounds.max[axis] + bounds.min[axis]) / 2 - bounds.center[axis]) > 1e-5) {
      fail("world-space bounds are inconsistent.");
    }
  }

  const textures = metadata.textures;
  if (!textures || !Number.isSafeInteger(textures.oversizedCount) || textures.oversizedCount !== 0) {
    fail("output contains oversized textures or lacks the required texture validation result.");
  }
  const textureLimit = metadata.optimizationProfile?.maxTextureSize ?? 2048;
  if (!Number.isSafeInteger(textureLimit) || textureLimit < 1
    || !Number.isFinite(textures.maxWidth) || !Number.isFinite(textures.maxHeight)
    || textures.maxWidth > textureLimit || textures.maxHeight > textureLimit) {
    fail("output texture dimensions exceed the validated profile limit.");
  }

  return metadata;
}

export function isPublishedArtifactValid(metadata) {
  try {
    assertPublishedArtifactMetadata(metadata);
    return true;
  } catch {
    return false;
  }
}
