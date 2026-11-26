export const COMPLEXITY_CLASSES = Object.freeze({
  SMALL: "SMALL",
  MEDIUM: "MEDIUM",
  TEXTURE_HEAVY: "TEXTURE_HEAVY",
  LARGE: "LARGE",
  HIGHLY_FRAGMENTED: "HIGHLY_FRAGMENTED",
});

export function complexityMetrics(analysis) {
  const meshInstances = Number(analysis.meshInstances ?? analysis.nodes ?? 0);
  const repeatedInstances = Number(analysis.repeatedGeometryInstances ?? 0);
  return {
    primitiveCount: Number(analysis.primitives ?? 0),
    nodeCount: Number(analysis.nodes ?? 0),
    meshCount: Number(analysis.meshes ?? 0),
    materialCount: Number(analysis.materials ?? 0),
    accessorCount: Number(analysis.accessors ?? 0),
    averageTrianglesPerPrimitive: Number(
      analysis.averageTrianglesPerPrimitive
      ?? ((analysis.storedTriangles ?? 0) / Math.max(1, analysis.primitives ?? 0)),
    ),
    repeatedGeometryRatio: meshInstances > 0 ? repeatedInstances / meshInstances : 0,
    sourceSizeBytes: Number(analysis.totalBytes ?? 0),
    textureCount: Number(analysis.textures ?? 0),
    textureBytes: Number(analysis.textureBytes ?? 0),
    estimatedTextureGPUBytes: Number(analysis.estimatedTextureGPUBytes ?? 0),
    sceneTriangles: Number(analysis.sceneTriangles ?? 0),
  };
}

export function classifyModelComplexity(analysis) {
  const metrics = complexityMetrics(analysis);
  const highlyFragmented = metrics.primitiveCount >= 20_000
    || metrics.materialCount >= 5_000
    || metrics.accessorCount >= 50_000
    || (
      metrics.primitiveCount >= 5_000
      && metrics.averageTrianglesPerPrimitive < 12
    );
  const textureHeavySignals = [
    metrics.textureCount >= 512,
    metrics.textureBytes >= 64 * 1024 * 1024,
    metrics.estimatedTextureGPUBytes >= 512 * 1024 * 1024,
    metrics.sourceSizeBytes >= 200 * 1024 * 1024,
    metrics.materialCount >= 800,
  ].filter(Boolean).length;
  const textureHeavy = textureHeavySignals >= 3;
  let complexityClass;
  if (highlyFragmented) {
    complexityClass = COMPLEXITY_CLASSES.HIGHLY_FRAGMENTED;
  } else if (textureHeavy) {
    complexityClass = COMPLEXITY_CLASSES.TEXTURE_HEAVY;
  } else if (
    metrics.primitiveCount <= 1_000
    && metrics.nodeCount <= 5_000
    && metrics.materialCount <= 512
  ) {
    complexityClass = COMPLEXITY_CLASSES.SMALL;
  } else if (
    metrics.primitiveCount <= 5_000
    && metrics.nodeCount <= 25_000
    && metrics.materialCount <= 2_000
  ) {
    complexityClass = COMPLEXITY_CLASSES.MEDIUM;
  } else {
    complexityClass = COMPLEXITY_CLASSES.LARGE;
  }
  return { complexityClass, metrics };
}

export function optimizationPathFor(complexityClass) {
  if (complexityClass === COMPLEXITY_CLASSES.SMALL) return "minimal-safe";
  if ([COMPLEXITY_CLASSES.MEDIUM, COMPLEXITY_CLASSES.TEXTURE_HEAVY].includes(complexityClass)) {
    return "standard-safe";
  }
  if (complexityClass === COMPLEXITY_CLASSES.LARGE) return "consolidated-safe";
  return "consolidated-fast";
}
