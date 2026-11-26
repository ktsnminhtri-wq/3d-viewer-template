import { randomUUID } from "node:crypto";
import {
  copyFile,
  mkdir,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Logger, NodeIO, PropertyType } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshGPUInstancing } from "@gltf-transform/extensions";
import { dedup, flatten, instance, prune } from "@gltf-transform/functions";
import { analyzeGLB, sha256File } from "./glb-utils.mjs";
import { consolidateTrianglePrimitives } from "./primitive-consolidation.mjs";
import { validateCandidate } from "./validate-model.mjs";

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, "..");
const EXPERIMENT_ROOT = path.join(PROJECT_ROOT, "experimental", "large-model-viewer");
const ARTIFACT_DIRECTORY = path.join(EXPERIMENT_ROOT, "artifact");

const EXPERIMENT_PROFILE = Object.freeze({
  name: "large-model-instancing-prototype",
  maxTextureSize: Number.MAX_SAFE_INTEGER,
  colorTextureQuality: 100,
  webpEffort: 0,
  preserveRenderedTriangles: true,
  runtimeInstancing: true,
  minimumInstanceCount: 2,
  allowedAddedRequiredExtensions: Object.freeze([
    "EXT_mesh_gpu_instancing",
    "KHR_mesh_primitive_restart",
  ]),
});

function formatMiB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

function normalizeRotations(document) {
  for (const node of document.getRoot().listNodes()) {
    const rotation = node.getRotation();
    const length = Math.hypot(...rotation);
    if (!Number.isFinite(length) || length <= 1e-12) {
      throw new Error(`Invalid node quaternion: ${node.getName() || "<unnamed>"}`);
    }
    if (Math.abs(length - 1) > 1e-10) {
      node.setRotation(rotation.map((value) => value / length));
    }

    const accessor = node
      .getExtension("EXT_mesh_gpu_instancing")
      ?.getAttribute("ROTATION");
    const array = accessor?.getArray();
    if (!(array instanceof Float32Array)) continue;
    let changed = false;
    for (let index = 0; index < array.length; index += 4) {
      const instanceLength = Math.hypot(
        array[index],
        array[index + 1],
        array[index + 2],
        array[index + 3],
      );
      if (!Number.isFinite(instanceLength) || instanceLength <= 1e-12) {
        throw new Error("Invalid instanced rotation quaternion.");
      }
      if (Math.abs(instanceLength - 1) <= 1e-6) continue;
      for (let component = 0; component < 4; component += 1) {
        array[index + component] /= instanceLength;
      }
      changed = true;
    }
    if (changed) accessor.setArray(array);
  }
}

const LINE_MODES = new Set([1, 2, 3]);

function nodeInstanceCount(node) {
  const instancing = node.getExtension("EXT_mesh_gpu_instancing");
  const attribute = instancing?.listAttributes?.()[0]
    ?? instancing?.getAttribute?.("TRANSLATION")
    ?? instancing?.getAttribute?.("ROTATION")
    ?? instancing?.getAttribute?.("SCALE");
  return attribute?.getCount?.() ?? 1;
}

function accessorBytes(accessor) {
  return accessor?.getArray()?.byteLength ?? 0;
}

function edgeStats(document) {
  const root = document.getRoot();
  const lineAccessors = new Set();
  const triangleAccessors = new Set();
  const classifications = {
    edge: { primitives: 0, instances: 0 },
    polyline: { primitives: 0, instances: 0 },
    other: { primitives: 0, instances: 0 },
  };
  let linePrimitives = 0;
  let trianglePrimitives = 0;
  let lineOnlyMeshes = 0;
  let mixedMeshes = 0;
  let lineVertices = 0;
  let lineSegments = 0;
  let lineDrawCalls = 0;

  for (const mesh of root.listMeshes()) {
    const primitives = mesh.listPrimitives();
    const lines = primitives.filter((primitive) => LINE_MODES.has(primitive.getMode()));
    const triangles = primitives.filter((primitive) => primitive.getMode() === 4);
    if (lines.length && triangles.length) mixedMeshes += 1;
    if (lines.length && !triangles.length) lineOnlyMeshes += 1;
    trianglePrimitives += triangles.length;

    const meshName = String(mesh.getName() || "");
    const classification = /polyline/i.test(meshName)
      ? "polyline"
      : /edge/i.test(meshName)
        ? "edge"
        : "other";
    const instanceCount = mesh.listParents()
      .filter((parent) => parent.propertyType === PropertyType.NODE)
      .reduce((sum, node) => sum + nodeInstanceCount(node), 0);

    for (const primitive of primitives) {
      const target = LINE_MODES.has(primitive.getMode()) ? lineAccessors : triangleAccessors;
      for (const accessor of primitive.listAttributes()) target.add(accessor);
      if (primitive.getIndices()) target.add(primitive.getIndices());
      if (!LINE_MODES.has(primitive.getMode())) continue;
      const count = primitive.getIndices()?.getCount()
        ?? primitive.getAttribute("POSITION")?.getCount()
        ?? 0;
      linePrimitives += 1;
      lineVertices += (primitive.getAttribute("POSITION")?.getCount() ?? 0) * instanceCount;
      lineSegments += (
        primitive.getMode() === 1
          ? Math.floor(count / 2)
          : primitive.getMode() === 2
            ? count
            : Math.max(0, count - 1)
      ) * instanceCount;
      lineDrawCalls += instanceCount;
      classifications[classification].primitives += 1;
      classifications[classification].instances += instanceCount;
    }
  }

  const uniqueLineBytes = [...lineAccessors]
    .reduce((sum, accessor) => sum + accessorBytes(accessor), 0);
  const exclusiveLineBytes = [...lineAccessors]
    .filter((accessor) => !triangleAccessors.has(accessor))
    .reduce((sum, accessor) => sum + accessorBytes(accessor), 0);
  return {
    linePrimitives,
    trianglePrimitives,
    totalPrimitives: linePrimitives + trianglePrimitives,
    lineOnlyMeshes,
    mixedMeshes,
    lineVertices,
    lineSegments,
    estimatedLineDrawCallsWithoutGPUInstancing: lineDrawCalls,
    uniqueLineAccessorBytes: uniqueLineBytes,
    exclusiveLineAccessorBytes: exclusiveLineBytes,
    classifications,
  };
}

function materialCoreSignature(material) {
  return JSON.stringify({
    alphaCutoff: material.getAlphaCutoff(),
    alphaMode: material.getAlphaMode(),
    baseColorFactor: material.getBaseColorFactor(),
    doubleSided: material.getDoubleSided(),
    emissiveFactor: material.getEmissiveFactor(),
    metallicFactor: material.getMetallicFactor(),
    roughnessFactor: material.getRoughnessFactor(),
  });
}

function triangleMaterialCoreSignatures(document) {
  const signatures = new Set();
  for (const mesh of document.getRoot().listMeshes()) {
    for (const primitive of mesh.listPrimitives()) {
      if (primitive.getMode() !== 4 || !primitive.getMaterial()) continue;
      signatures.add(materialCoreSignature(primitive.getMaterial()));
    }
  }
  return [...signatures].sort();
}

function removeLines(document, mode) {
  let removed = 0;
  for (const mesh of document.getRoot().listMeshes()) {
    const keepPolyline = mode === "reduced" && /polyline/i.test(String(mesh.getName() || ""));
    for (const primitive of [...mesh.listPrimitives()]) {
      if (!LINE_MODES.has(primitive.getMode()) || keepPolyline) continue;
      mesh.removePrimitive(primitive);
      primitive.dispose();
      removed += 1;
    }
  }
  return removed;
}

async function buildVariant({
  io,
  baselinePath,
  outputPath,
  edgeMode,
  consolidate = false,
}) {
  const started = performance.now();
  const document = await io.read(baselinePath);
  const edgeBefore = edgeStats(document);
  const removedLinePrimitives = removeLines(document, edgeMode);
  await document.transform(prune({
    keepAttributes: true,
    keepExtras: false,
    keepLeaves: false,
    keepSolidTextures: true,
  }));
  let consolidation = null;
  if (consolidate) {
    // Process each shared Mesh definition exactly once. The general join()
    // transform operates per Node and is pathological for this scene because
    // 153k Nodes reuse only 596 Mesh definitions.
    consolidation = consolidateTrianglePrimitives(document);
    await document.transform(prune({
      keepAttributes: true,
      keepExtras: false,
      keepLeaves: false,
      keepSolidTextures: true,
    }));
  }
  normalizeRotations(document);
  await document.transform(instance({ min: EXPERIMENT_PROFILE.minimumInstanceCount }));
  normalizeRotations(document);
  const extension = document
    .getRoot()
    .listExtensionsUsed()
    .find((item) => item.extensionName === EXTMeshGPUInstancing.EXTENSION_NAME);
  if (extension) extension.setRequired(true);
  const edgeAfter = edgeStats(document);
  await io.write(outputPath, document);
  return {
    buildDurationMs: Math.round(performance.now() - started),
    removedLinePrimitives,
    consolidation,
    edgeBefore,
    edgeAfter,
  };
}

async function replaceDirectory(stageDirectory, targetDirectory) {
  const previousDirectory = `${targetDirectory}.previous-${randomUUID()}`;
  let hadPrevious = false;
  try {
    await rename(targetDirectory, previousDirectory);
    hadPrevious = true;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  try {
    await rename(stageDirectory, targetDirectory);
  } catch (error) {
    if (hadPrevious) await rename(previousDirectory, targetDirectory);
    throw error;
  }
  if (hadPrevious) await rm(previousDirectory, { recursive: true, force: true });
}

function compactMetrics(analysis) {
  return {
    sizeBytes: analysis.totalBytes,
    triangles: analysis.sceneTriangles,
    nodes: analysis.nodes,
    meshes: analysis.meshes,
    primitives: analysis.primitives,
    materials: analysis.materials,
    textures: analysis.textures,
    textureBytes: analysis.textureBytes,
    estimatedTextureGPUBytes: analysis.estimatedTextureGPUBytes,
    estimatedDrawCalls: analysis.sceneDrawCalls,
    repeatedGeometryGroups: analysis.repeatedGeometryMaterialGroups,
    repeatedInstances: analysis.repeatedGeometryInstances,
    instancedBatchCount: analysis.instancedBatchCount,
    instancedInstanceCount: analysis.instancedInstanceCount,
    bounds: analysis.bounds,
    cameraTarget: analysis.cameraTarget,
  };
}

async function build(sourceArgument) {
  if (!sourceArgument) {
    throw new Error('Usage: npm run experimental:build -- "D:\\Models\\5towers.glb"');
  }
  const sourcePath = path.resolve(sourceArgument);
  if (path.extname(sourcePath).toLowerCase() !== ".glb") {
    throw new Error("Experimental source must be a .glb file.");
  }
  const sourceStats = await stat(sourcePath);
  if (!sourceStats.isFile()) throw new Error("Experimental source is not a file.");

  const started = performance.now();
  const sourceSHA = await sha256File(sourcePath);
  const sourceAnalysis = await analyzeGLB(sourcePath);
  if (sourceAnalysis.externalResourceURIs.length) {
    throw new Error("Prototype currently requires a self-contained GLB with no external resources.");
  }
  console.info(`Source: ${path.basename(sourcePath)} (${formatMiB(sourceStats.size)})`);
  console.info(`Repeated groups: ${sourceAnalysis.repeatedGeometryMaterialGroups.toLocaleString()}`);
  console.info(`Repeated instances: ${sourceAnalysis.repeatedGeometryInstances.toLocaleString()}`);

  const stageDirectory = `${ARTIFACT_DIRECTORY}.stage-${randomUUID()}`;
  await mkdir(stageDirectory, { recursive: true });
  const baselinePath = path.join(stageDirectory, "baseline.glb");
  const instancedPath = path.join(stageDirectory, "instanced.glb");
  const fullEdgesPath = path.join(stageDirectory, "full-edges.glb");
  const noEdgesPath = path.join(stageDirectory, "no-edges.glb");
  const reducedEdgesPath = path.join(stageDirectory, "reduced-edges.glb");
  const consolidatedPath = path.join(stageDirectory, "consolidated.glb");
  const consolidatedFacesPath = path.join(stageDirectory, ".consolidated-faces.glb");
  try {
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
    io.setLogger(new Logger(Logger.Verbosity.WARN));
    const document = await io.read(sourcePath);

    // Common, lossless preparation for both variants. Texture images, material
    // properties and rendered triangles are not altered.
    await document.transform(
      dedup({ keepUniqueNames: false, propertyTypes: [PropertyType.MATERIAL] }),
      prune({
        keepAttributes: true,
        keepExtras: false,
        keepLeaves: false,
        keepSolidTextures: true,
      }),
      dedup({ keepUniqueNames: false, propertyTypes: [PropertyType.ACCESSOR] }),
      dedup({ keepUniqueNames: false, propertyTypes: [PropertyType.MESH] }),
      flatten(),
    );
    normalizeRotations(document);
    await io.write(baselinePath, document);

    // The only structural difference in the second artifact is exact repeated
    // mesh instancing. glTF-Transform groups only compatible Mesh definitions.
    await document.transform(instance({ min: EXPERIMENT_PROFILE.minimumInstanceCount }));
    normalizeRotations(document);
    const extension = document
      .getRoot()
      .listExtensionsUsed()
      .find((item) => item.extensionName === EXTMeshGPUInstancing.EXTENSION_NAME);
    if (extension) extension.setRequired(true);
    await io.write(instancedPath, document);
    await copyFile(instancedPath, fullEdgesPath);

    console.info("Building NO_EDGES variant...");
    const noEdgesBuild = await buildVariant({
      io,
      baselinePath,
      outputPath: noEdgesPath,
      edgeMode: "none",
    });
    console.info("Building REDUCED_EDGES variant...");
    const reducedEdgesBuild = await buildVariant({
      io,
      baselinePath,
      outputPath: reducedEdgesPath,
      edgeMode: "reduced",
    });
    console.info("Building REDUCED_EDGES + CONSOLIDATED variant...");
    const consolidatedBuild = await buildVariant({
      io,
      baselinePath,
      outputPath: consolidatedPath,
      edgeMode: "reduced",
      consolidate: true,
    });
    // Face-only companion for validation. SketchUp linework can legitimately
    // extend far outside the architectural surface bounds.
    const consolidatedFacesBuild = await buildVariant({
      io,
      baselinePath,
      outputPath: consolidatedFacesPath,
      edgeMode: "none",
      consolidate: true,
    });

    const baselineAnalysis = await analyzeGLB(baselinePath);
    const instancedAnalysis = await analyzeGLB(instancedPath);
    const noEdgesAnalysis = await analyzeGLB(noEdgesPath);
    const reducedEdgesAnalysis = await analyzeGLB(reducedEdgesPath);
    const consolidatedAnalysis = await analyzeGLB(consolidatedPath);
    const consolidatedFacesAnalysis = await analyzeGLB(consolidatedFacesPath);
    console.info("Validating BASELINE...");
    await validateCandidate({
      sourcePath,
      candidatePath: baselinePath,
      sourceAnalysis,
      candidateAnalysis: baselineAnalysis,
      profile: EXPERIMENT_PROFILE,
      projectRoot: PROJECT_ROOT,
    });
    const edgeValidationSourceAnalysis = {
      ...baselineAnalysis,
      bounds: noEdgesAnalysis.bounds,
      materialCoreSignatures: triangleMaterialCoreSignatures(await io.read(baselinePath)),
    };
    for (const [candidatePath, candidateAnalysis, validationBounds] of [
      [noEdgesPath, noEdgesAnalysis],
      [reducedEdgesPath, reducedEdgesAnalysis, noEdgesAnalysis.bounds],
      [consolidatedFacesPath, consolidatedFacesAnalysis],
      [consolidatedPath, consolidatedAnalysis, consolidatedFacesAnalysis.bounds],
    ]) {
      console.info(`Validating ${path.basename(candidatePath, ".glb").toUpperCase()}...`);
      await validateCandidate({
        sourcePath: baselinePath,
        candidatePath,
        sourceAnalysis: edgeValidationSourceAnalysis,
        candidateAnalysis: validationBounds
          ? { ...candidateAnalysis, bounds: validationBounds }
          : candidateAnalysis,
        profile: EXPERIMENT_PROFILE,
        projectRoot: PROJECT_ROOT,
      });
    }
    console.info("Validating INSTANCED...");
    await validateCandidate({
      sourcePath,
      candidatePath: instancedPath,
      sourceAnalysis,
      candidateAnalysis: instancedAnalysis,
      profile: EXPERIMENT_PROFILE,
      projectRoot: PROJECT_ROOT,
    });
    const currentSourceSHA = await sha256File(sourcePath);
    if (currentSourceSHA !== sourceSHA) {
      throw new Error("Source GLB changed during the experimental build.");
    }

    const metadata = {
      schemaVersion: 2,
      experimental: true,
      source: {
        name: path.basename(sourcePath),
        sha256: sourceSHA,
        sizeBytes: sourceStats.size,
      },
      baseline: {
        ...compactMetrics(baselineAnalysis),
        sha256: await sha256File(baselinePath),
      },
      instanced: {
        ...compactMetrics(instancedAnalysis),
        sha256: await sha256File(instancedPath),
      },
      "full-edges": {
        ...compactMetrics(instancedAnalysis),
        sha256: await sha256File(fullEdgesPath),
      },
      "no-edges": {
        ...compactMetrics(noEdgesAnalysis),
        sha256: await sha256File(noEdgesPath),
      },
      "reduced-edges": {
        ...compactMetrics(reducedEdgesAnalysis),
        sha256: await sha256File(reducedEdgesPath),
      },
      consolidated: {
        ...compactMetrics(consolidatedAnalysis),
        sha256: await sha256File(consolidatedPath),
      },
      instancing: {
        repeatedGroupsDetected: baselineAnalysis.repeatedGeometryMaterialGroups,
        groupsInstanced: instancedAnalysis.instancedBatchCount,
        objectsReplaced: instancedAnalysis.instancedInstanceCount,
        resultingInstancedDrawCalls: instancedAnalysis.sceneDrawCalls,
        estimatedDrawCallReduction:
          baselineAnalysis.sceneDrawCalls - instancedAnalysis.sceneDrawCalls,
      },
      validation: {
        passed: true,
        sourceSHAUnchanged: true,
        renderedTrianglesPreserved:
          sourceAnalysis.sceneTriangles === instancedAnalysis.sceneTriangles,
        boundsPreserved: true,
        materialCorePreserved: true,
        transparencyPreserved: true,
      },
      edgeAudit: {
        full: edgeStats(await io.read(instancedPath)),
        noEdges: noEdgesBuild,
        reducedEdges: reducedEdgesBuild,
      },
      consolidation: {
        ...consolidatedBuild,
        faceValidationBuildDurationMs: consolidatedFacesBuild.buildDurationMs,
        primitiveReduction: reducedEdgesAnalysis.primitives - consolidatedAnalysis.primitives,
        estimatedDrawCallReduction:
          reducedEdgesAnalysis.sceneDrawCalls - consolidatedAnalysis.sceneDrawCalls,
        renderedTrianglesPreserved:
          reducedEdgesAnalysis.sceneTriangles === consolidatedAnalysis.sceneTriangles,
      },
      buildDurationMs: Math.round(performance.now() - started),
    };
    await writeFile(
      path.join(stageDirectory, "metadata.json"),
      `${JSON.stringify(metadata, null, 2)}\n`,
      "utf8",
    );
    await rm(consolidatedFacesPath, { force: true });
    await replaceDirectory(stageDirectory, ARTIFACT_DIRECTORY);

    console.info("\nExperimental artifacts ready.");
    console.info(`Baseline:  ${formatMiB(baselineAnalysis.totalBytes)}, ${baselineAnalysis.sceneDrawCalls.toLocaleString()} estimated draws`);
    console.info(`Instanced: ${formatMiB(instancedAnalysis.totalBytes)}, ${instancedAnalysis.sceneDrawCalls.toLocaleString()} estimated draws`);
    console.info(`No edges: ${formatMiB(noEdgesAnalysis.totalBytes)}, ${noEdgesAnalysis.sceneDrawCalls.toLocaleString()} estimated draws`);
    console.info(`Reduced:  ${formatMiB(reducedEdgesAnalysis.totalBytes)}, ${reducedEdgesAnalysis.sceneDrawCalls.toLocaleString()} estimated draws`);
    console.info(`Merged:   ${formatMiB(consolidatedAnalysis.totalBytes)}, ${consolidatedAnalysis.sceneDrawCalls.toLocaleString()} estimated draws`);
    console.info(`Triangles: ${sourceAnalysis.sceneTriangles.toLocaleString()} -> ${instancedAnalysis.sceneTriangles.toLocaleString()}`);
    console.info(`Output:    ${ARTIFACT_DIRECTORY}`);
  } catch (error) {
    await rm(stageDirectory, { recursive: true, force: true });
    throw error;
  }
}

try {
  await build(process.argv[2]);
} catch (error) {
  console.error(`\nEXPERIMENTAL BUILD FAILED\n${error.stack ?? error.message}`);
  process.exitCode = 1;
}
