import {instanceTriangles as instance} from "./triangle-instancing.mjs";
import {mergeStaticLines,hasIdentitySensitiveLines} from "./merge-static-lines.mjs";
import { mergeStaticTriangles } from "./merge-static-triangles.mjs";
import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  Logger,
  NodeIO,
  PropertyType,
} from "@gltf-transform/core";
import {
  ALL_EXTENSIONS,
  EXTMeshGPUInstancing,
  EXTTextureWebP,
} from "@gltf-transform/extensions";
import {
  compressTexture,
  dedup,
  flatten,
  getTextureColorSpace,
  join,
  prune,
} from "@gltf-transform/functions";
import sharp from "sharp";
import {
  classifyModelComplexity,
  COMPLEXITY_CLASSES,
  optimizationPathFor,
} from "./publisher-complexity.mjs";
import { consolidateTrianglePrimitives } from "./primitive-consolidation.mjs";
import { VIEWER_SAFE_PROFILE } from "./publisher-profile.mjs";

function countPrimitiveTriangles(primitive) {
  const count = primitive.getIndices()?.getCount()
    ?? primitive.getAttribute("POSITION")?.getCount()
    ?? 0;
  const mode = primitive.getMode();
  if (mode === 4) return Math.floor(count / 3);
  if (mode === 5 || mode === 6) return Math.max(0, count - 2);
  return 0;
}

function collectStats(document) {
  const root = document.getRoot();
  const meshes = root.listMeshes();
  const primitives = meshes.flatMap((mesh) => mesh.listPrimitives());
  let sceneTriangles = 0;

  function visitNode(node) {
    const mesh = node.getMesh();
    if (mesh) {
      const batch = node.getExtension("EXT_mesh_gpu_instancing");
      const instanceCount = batch
        ? Math.min(...batch.listAttributes().map((accessor) => accessor.getCount()))
        : 1;
      sceneTriangles += instanceCount * mesh.listPrimitives().reduce(
        (total, primitive) => total + countPrimitiveTriangles(primitive),
        0,
      );
    }
    for (const child of node.listChildren()) visitNode(child);
  }
  for (const scene of root.listScenes()) {
    for (const child of scene.listChildren()) visitNode(child);
  }

  return {
    scenes: root.listScenes().length,
    nodes: root.listNodes().length,
    meshes: meshes.length,
    primitives: primitives.length,
    materials: root.listMaterials().length,
    textures: root.listTextures().length,
    accessors: root.listAccessors().length,
    storedTriangles: primitives.reduce(
      (total, primitive) => total + countPrimitiveTriangles(primitive),
      0,
    ),
    sceneTriangles,
    textureBytes: root.listTextures().reduce(
      (total, texture) => total + (texture.getImage()?.byteLength ?? 0),
      0,
    ),
    averageTrianglesPerPrimitive: primitives.length
      ? primitives.reduce((total, primitive) => total + countPrimitiveTriangles(primitive), 0)
        / primitives.length
      : 0,
  };
}

function normalizeJoinedNormals(document) {
  const visited = new Set();
  let normalizedVectors = 0;
  let zeroLengthVectors = 0;

  for (const mesh of document.getRoot().listMeshes()) {
    for (const primitive of mesh.listPrimitives()) {
      const normal = primitive.getAttribute("NORMAL");
      if (!normal || visited.has(normal)) continue;
      visited.add(normal);
      const array = normal.getArray();
      if (!(array instanceof Float32Array)) continue;

      let modified = false;
      for (let index = 0; index < array.length; index += 3) {
        const x = array[index];
        const y = array[index + 1];
        const z = array[index + 2];
        const length = Math.hypot(x, y, z);
        if (!Number.isFinite(length) || length <= 1e-12) {
          zeroLengthVectors += 1;
          continue;
        }
        if (Math.abs(length - 1) <= 1e-6) continue;
        array[index] = x / length;
        array[index + 1] = y / length;
        array[index + 2] = z / length;
        normalizedVectors += 1;
        modified = true;
      }
      if (modified) normal.setArray(array);
    }
  }

  if (zeroLengthVectors > 0) {
    throw new Error(`Join produced ${zeroLengthVectors} zero-length normal vectors.`);
  }
  if (normalizedVectors > 0) {
    console.info(`Normalized ${normalizedVectors} transformed normal vectors after join.`);
  }
}

function normalizeNodeRotations(document) {
  let normalizedRotations = 0;
  let normalizedInstanceRotations = 0;

  for (const node of document.getRoot().listNodes()) {
    const rotation = node.getRotation();
    const length = Math.hypot(...rotation);
    if (!Number.isFinite(length) || length <= 1e-12) {
      throw new Error(`Optimizer produced an invalid rotation quaternion on node "${node.getName()}".`);
    }
    if (Math.abs(length - 1) > 1e-10) {
      node.setRotation(rotation.map((value) => value / length));
      normalizedRotations += 1;
    }

    const batchRotation = node
      .getExtension("EXT_mesh_gpu_instancing")
      ?.getAttribute("ROTATION");
    const array = batchRotation?.getArray();
    if (!(array instanceof Float32Array)) continue;
    for (let index = 0; index < array.length; index += 4) {
      const instanceLength = Math.hypot(
        array[index],
        array[index + 1],
        array[index + 2],
        array[index + 3],
      );
      if (!Number.isFinite(instanceLength) || instanceLength <= 1e-12) {
        throw new Error("Optimizer produced an invalid instanced rotation quaternion.");
      }
      if (Math.abs(instanceLength - 1) <= 1e-6) continue;
      for (let component = 0; component < 4; component += 1) {
        array[index + component] /= instanceLength;
      }
      normalizedInstanceRotations += 1;
    }
    if (normalizedInstanceRotations > 0) batchRotation.setArray(array);
  }

  if (normalizedRotations > 0) {
    console.info(`Normalized ${normalizedRotations} node rotation quaternion(s) after transforms.`);
  }
  if (normalizedInstanceRotations > 0) {
    console.info(`Normalized ${normalizedInstanceRotations} instanced rotation quaternion(s) after transforms.`);
  }
}

async function processTextures(document, profile) {
  const textures = document.getRoot().listTextures();
  const concurrency = Math.max(1, Math.floor(profile.textureConcurrency ?? 1));
  const rows = new Array(textures.length);
  const resultCache = new Map();
  let cursor = 0;

  async function processOne(texture, textureIndex) {
    const image = texture.getImage();
    const mimeType = texture.getMimeType();
    const sourceURI = texture.getURI();
    const textureName = texture.getName() || null;
    if (!image || !["image/jpeg", "image/png", "image/webp"].includes(mimeType)) {
      rows[textureIndex] = {
        textureIndex,
        name: textureName,
        status: "unsupported",
        sourceFormat: mimeType,
        inputBytes: image?.byteLength ?? 0,
      };
      return;
    }

    const metadataStarted = performance.now();
    const metadata = await sharp(image).metadata();
    const metadataMs = Math.round(performance.now() - metadataStarted);
    const oversized = Math.max(metadata.width ?? 0, metadata.height ?? 0) > profile.maxTextureSize;
    if (profile.textureStrategy === "source") {
      if (!oversized) {
        rows[textureIndex] = {
          textureIndex,
          name: textureName,
          status: "source-passthrough",
          sourceFormat: mimeType,
          inputBytes: image.byteLength,
          outputBytes: image.byteLength,
          width: metadata.width ?? 0,
          height: metadata.height ?? 0,
          hasAlpha: Boolean(metadata.hasAlpha),
          resizeRequired: false,
          metadataMs,
          totalMs: metadataMs,
        };
        return;
      }
      const scale = profile.maxTextureSize / Math.max(metadata.width, metadata.height);
      const targetWidth = Math.max(1, Math.round(metadata.width * scale));
      const targetHeight = Math.max(1, Math.round(metadata.height * scale));
      const transformStarted = performance.now();
      const resizedImage = await sharp(image)
        .resize(targetWidth, targetHeight, { fit: "fill", kernel: "lanczos3" })
        .png({ compressionLevel: 6, adaptiveFiltering: true })
        .toBuffer();
      const ownedImage = Uint8Array.from(resizedImage);
      texture.setImage(ownedImage).setMimeType("image/png");
      if (sourceURI) texture.setURI(sourceURI.replace(/\.(?:jpe?g|png|webp)$/i, ".png"));
      const transformMs = Math.round(performance.now() - transformStarted);
      rows[textureIndex] = {
        textureIndex,
        name: textureName,
        status: "source-resized",
        sourceFormat: mimeType,
        inputBytes: image.byteLength,
        outputBytes: ownedImage.byteLength,
        width: metadata.width ?? 0,
        height: metadata.height ?? 0,
        targetWidth,
        targetHeight,
        hasAlpha: Boolean(metadata.hasAlpha),
        resizeRequired: true,
        metadataMs,
        transformMs,
        totalMs: metadataMs + transformMs,
      };
      return;
    }
    const needsWebP = mimeType !== "image/webp";
    if (!oversized && !needsWebP) {
      rows[textureIndex] = {
        textureIndex,
        name: textureName,
        status: "passthrough",
        sourceFormat: mimeType,
        inputBytes: image.byteLength,
        outputBytes: image.byteLength,
        width: metadata.width ?? 0,
        height: metadata.height ?? 0,
        hasAlpha: Boolean(metadata.hasAlpha),
        resizeRequired: false,
        metadataMs,
      };
      return;
    }

    const colorTexture = getTextureColorSpace(texture) === "srgb";
    const cacheKey = createHash("sha256")
      .update(image)
      .update(JSON.stringify({
        mimeType,
        oversized,
        colorTexture,
        maxTextureSize: profile.maxTextureSize,
        quality: profile.colorTextureQuality,
        effort: profile.webpEffort,
        minimumSavingsRatio: profile.minimumTextureSavingsRatio,
      }))
      .digest("hex");
    const existing = resultCache.get(cacheKey);
    if (existing) {
      const cached = await existing;
      texture.setImage(cached.image).setMimeType(cached.mimeType);
      if (sourceURI) {
        texture.setURI(cached.mimeType === mimeType
          ? sourceURI
          : sourceURI.replace(/\.(?:jpe?g|png|webp)$/i, ".webp"));
      }
      rows[textureIndex] = {
        ...cached.row,
        textureIndex,
        name: textureName,
        status: "cache-hit",
        metadataMs,
      };
      return;
    }

    const operation = (async () => {
      const transformStarted = performance.now();
      await compressTexture(texture, {
        encoder: sharp,
        targetFormat: "webp",
        effort: profile.webpEffort,
        ...(oversized ? { resize: [profile.maxTextureSize, profile.maxTextureSize] } : {}),
        ...(colorTexture ? { quality: profile.colorTextureQuality } : { lossless: true }),
      });
      const transformMs = Math.round(performance.now() - transformStarted);
      const encodedImage = texture.getImage();
      const minimumSavingsRatio = Math.max(0, Math.min(1, profile.minimumTextureSavingsRatio ?? 0));
      const retainSource = !oversized
        && encodedImage
        && encodedImage.byteLength >= image.byteLength * (1 - minimumSavingsRatio);
      if (retainSource) {
        texture.setImage(image).setMimeType(mimeType).setURI(sourceURI);
      }
      const copyStarted = performance.now();
      const finalImage = texture.getImage();
      const ownedImage = finalImage ? Uint8Array.from(finalImage) : null;
      if (ownedImage) texture.setImage(ownedImage);
      const copyMs = Math.round(performance.now() - copyStarted);
      const result = {
        image: ownedImage,
        mimeType: texture.getMimeType(),
        row: {
          textureIndex,
          name: textureName,
          status: retainSource ? "retained-source" : "encoded",
          sourceFormat: mimeType,
          inputBytes: image.byteLength,
          outputBytes: ownedImage?.byteLength ?? 0,
          width: metadata.width ?? 0,
          height: metadata.height ?? 0,
          hasAlpha: Boolean(metadata.hasAlpha),
          resizeRequired: oversized,
          decodedBytes: (metadata.width ?? 0) * (metadata.height ?? 0)
            * (metadata.hasAlpha ? 4 : 3),
          oversized,
          colorTexture,
          metadataMs,
          transformMs,
          copyMs,
          totalMs: metadataMs + transformMs + copyMs,
        },
      };
      return result;
    })();
    resultCache.set(cacheKey, operation);
    const result = await operation;
    rows[textureIndex] = result.row;
  }

  async function worker() {
    while (cursor < textures.length) {
      const textureIndex = cursor++;
      await processOne(textures[textureIndex], textureIndex);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, textures.length) }, () => worker()));
  const encoded = rows.filter((row) => row?.status === "encoded").length;
  const cacheHits = rows.filter((row) => row?.status === "cache-hit").length;
  const passthrough = rows.filter((row) => row?.status === "passthrough").length;
  const retainedSource = rows.filter((row) => row?.status === "retained-source").length;
  const resized = rows.filter((row) => row?.resizeRequired).length;
  const sourcePassthrough = rows.filter((row) => row?.status === "source-passthrough").length;
  return {
    concurrency,
    encoded,
    cacheHits,
    passthrough,
    retainedSource,
    resized,
    sourcePassthrough,
    rows,
  };
}

export async function optimizeModel({
  inputPath,
  outputPath,
  reportPath = null,
  profile = VIEWER_SAFE_PROFILE,
  sourceAnalysis = null,
} = {}) {
  if (!inputPath || !outputPath) {
    throw new Error("optimizeModel requires explicit inputPath and outputPath.");
  }
  if (profile.name !== "viewer-safe") {
    throw new Error(`Unsupported optimization profile: ${profile.name}`);
  }

  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  io.setLogger(new Logger(Logger.Verbosity.WARN));
  const timings = {};
  async function timed(stage, operation) {
    const started = performance.now();
    const result = await operation();
    timings[stage] = Math.round(performance.now() - started);
    console.info(`Stage ${stage}: ${timings[stage]} ms`);
    return result;
  }
  console.info(`Reading ${inputPath}...`);
  const document = await timed("read", () => io.read(inputPath));
  const protectLineIdentities = hasIdentitySensitiveLines(document);
  const before = await timed("collectBefore", () => collectStats(document));
  const classification = classifyModelComplexity(sourceAnalysis ?? before);
  const optimizationPath = optimizationPathFor(classification.complexityClass);
  const scalableConsolidation = [
    COMPLEXITY_CLASSES.LARGE,
    COMPLEXITY_CLASSES.HIGHLY_FRAGMENTED,
  ].includes(classification.complexityClass);
  const joinAcrossSiblingMeshes = before.primitives > 2_000;
  let consolidation = {
    inputPrimitives: before.primitives,
    outputPrimitives: before.primitives,
    consolidationGroupCount: 0,
    joinedPrimitiveCount: 0,
    mergedPrimitiveCount: 0,
  };
  console.info(`Complexity: ${classification.complexityClass}`);
  console.info(`Optimization path: ${optimizationPath}`);
  console.info("Before transforms:", before);

  // Ignore exporter-generated names, but retain all render properties, texture
  // relationships, extensions, and extras when comparing materials.
  await timed("dedupMaterialsInitial", () => document.transform(
    dedup({
      keepUniqueNames: false,
      propertyTypes: [PropertyType.MATERIAL],
    }),
  ));

  if (scalableConsolidation) {
    // Consolidate each shared Mesh definition once before global accessor/mesh
    // deduplication. This keeps the algorithm linear in primitive count and
    // avoids join() cloning work across every scene Node.
    consolidation = await timed(
      "primitiveConsolidation",
      () => consolidateTrianglePrimitives(document),
    );
    await timed("pruneStructure", () => document.transform(prune({
        keepAttributes: true,
        keepExtras: false,
        keepLeaves: false,
        keepSolidTextures: true,
      })));
    await timed("dedupAccessors", () => document.transform(dedup({
        keepUniqueNames: false,
        propertyTypes: [PropertyType.ACCESSOR],
      })));
    await timed("dedupMeshes", () => document.transform(dedup({
        keepUniqueNames: false,
        propertyTypes: [PropertyType.MESH],
      })));
    await timed("flatten", () => document.transform(flatten()));
    if (profile.runtimeInstancing) {
      await timed("instance", () => document.transform(instance({ min: profile.minimumInstanceCount })));
    }
  } else if ([
    COMPLEXITY_CLASSES.MEDIUM,
    COMPLEXITY_CLASSES.TEXTURE_HEAVY,
  ].includes(classification.complexityClass)) {
    // Join compatible static sibling meshes within each hierarchy level. This
    // avoids one global building mesh while still batching exact materials and
    // preserving world-space geometry.
    await timed("join", () => document.transform(join({
        keepMeshes: !joinAcrossSiblingMeshes,
        keepNamed: false,
        cleanup: false,
      })));
    await timed("pruneStructure", () => document.transform(prune({
        keepAttributes: true,
        keepExtras: false,
        keepLeaves: false,
        keepSolidTextures: true,
      })));
    await timed("dedupStructure", () => document.transform(dedup({
        keepUniqueNames: false,
        propertyTypes: [
          PropertyType.ACCESSOR,
          PropertyType.MESH,
          PropertyType.TEXTURE,
          PropertyType.MATERIAL,
        ],
      })));
    await timed("normalizeJoinedNormals", () => normalizeJoinedNormals(document));
    if (profile.runtimeInstancing) {
      await timed("flatten", () => document.transform(flatten()));
      await timed("instance", () => document.transform(instance({ min: profile.minimumInstanceCount })));
    }
  } else {
    // SMALL: retain the original mesh layout and only perform correctness-safe
    // cleanup. Do not pay for join, accessor hashing, flatten, or consolidation.
    await timed("pruneStructure", () => document.transform(prune({
      keepAttributes: true,
      keepExtras: false,
      keepLeaves: false,
      keepSolidTextures: true,
    })));
  }

  // Bound native image work to avoid an unbounded Sharp queue. Results are
  // installed by stable texture index, and each payload is copied out of
  // Sharp's reusable Buffer pool before GLB serialization.
  const textureProcessing = await timed("textures", () => processTextures(document, profile));

  if (document.getRoot().listTextures().some((texture) => texture.getMimeType() === "image/webp")) {
    const existingWebPExtension = document
      .getRoot()
      .listExtensionsUsed()
      .find((extension) => extension.extensionName === EXTTextureWebP.EXTENSION_NAME);
    (existingWebPExtension ?? document.createExtension(EXTTextureWebP)).setRequired(true);
  }

  await timed("dedupTexturesMaterialsFinal", () => document.transform(dedup({
      keepUniqueNames: false,
      propertyTypes: [PropertyType.TEXTURE, PropertyType.MATERIAL],
    })));
  await timed("pruneFinal", () => document.transform(prune({
      keepAttributes: true,
      keepExtras: false,
      keepLeaves: false,
      keepSolidTextures: true,
    })));

  // Transform flattening/joining can introduce small floating-point drift in
  // decomposed node rotations. glTF requires every stored quaternion to be a
  // unit quaternion, so normalize only that representation before validation.
  await timed("normalizeRotations", () => normalizeNodeRotations(document));

  const instancingExtension = document
    .getRoot()
    .listExtensionsUsed()
    .find((extension) => extension.extensionName === EXTMeshGPUInstancing.EXTENSION_NAME);
  if (instancingExtension) instancingExtension.setRequired(true);

  // Scene-wide draw-call reduction, independent of the complexity class: join
  // static opaque triangles that share one final material. Runs after material
  // dedup and instancing so material identity and instance batches are final.
  let staticTriangleMerge = null;
  if (profile.staticTriangleMerge && classification.complexityClass !== COMPLEXITY_CLASSES.SMALL) {
    staticTriangleMerge = await timed("mergeStaticTriangles", () => mergeStaticTriangles(document));
    console.info(
      `Static triangle merge: ${staticTriangleMerge.inputPrimitives} -> ${staticTriangleMerge.outputPrimitives} scene primitives in ${staticTriangleMerge.groupCount} group(s).`,
    );
    if (staticTriangleMerge.groupCount > 0) {
      await timed("pruneAfterTriangleMerge", () => document.transform(prune({
        keepAttributes: true,
        keepExtras: false,
        keepLeaves: false,
        keepSolidTextures: true,
      })));
    }
  }

  const lineMerge = await timed("mergeStaticLines", () => protectLineIdentities ? {groups:[],preserved:[{reason:"source identity/animation/multiple-scenes gate"}]} : mergeStaticLines(document));
  const after = await timed("collectAfter", () => collectStats(document));
  if (profile.preserveRenderedTriangles && after.sceneTriangles !== before.sceneTriangles) {
    throw new Error(
      `Rendered scene triangle count changed from ${before.sceneTriangles} to ${after.sceneTriangles}. Refusing output.`,
    );
  }

  console.info("After transforms:", after);
  console.info(`Writing ${outputPath}...`);
  await timed("write", () => io.write(outputPath, document));
  if (reportPath) {
    await writeFile(
      reportPath,
      `${JSON.stringify({
        profile: profile.name,
        strategy: optimizationPath,
        complexity: classification,
        consolidation,
        staticTriangleMerge,
        input: path.basename(inputPath),
        output: path.basename(outputPath),
        before,
        after,
    lineMerge,
        textureProcessing,
        timings,
      }, null, 2)}\n`,
      "utf8",
    );
  }
  console.info("Optimization completed successfully without geometry simplification.");
  return {
    before,
    after,
    lineMerge,
    timings,
    complexity: classification,
    optimizationPath,
    consolidation,
    staticTriangleMerge,
    textureProcessing,
  };
}

const isCLI = process.argv[1]
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCLI) {
  const inputPath = process.argv[2] ?? "./model-source-backup.glb";
  const outputPath = process.argv[3] ?? "./model-optimized.glb";
  const reportPath = process.argv[4] ?? "./optimization-transform-report.json";
  await optimizeModel({ inputPath, outputPath, reportPath });
}
