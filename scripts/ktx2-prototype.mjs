import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  access,
  mkdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { getTextureColorSpace, listTextureSlots } from "@gltf-transform/functions";
import { read as readKTX } from "ktx-parse";
import sharp from "sharp";
import { analyzeGLB } from "./glb-utils.mjs";
import { optimizeModel } from "./optimize-model.mjs";
import { VIEWER_SAFE_PROFILE } from "./publisher-profile.mjs";
import { validateCandidate } from "./validate-model.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ARTIFACT_ROOT = path.join(ROOT, "experimental", "ktx2-prototype", "artifact");
const REPRESENTATIVE_ROOT = path.join(ARTIFACT_ROOT, "representative");
const KTX = path.join(ROOT, ".tools", "ktx", "bin", "ktx.exe");
const GLTF_TRANSFORM_CLI = path.join(
  ROOT,
  "node_modules",
  "@gltf-transform",
  "cli",
  "bin",
  "cli.js",
);
const DEFAULT_SOURCE = "D:/GLB-TEST/240226_CELADON KHUE_FULL HOUSE.glb";
const MAX_TEXTURE_SIZE = 2048;
const REPRESENTATIVES = Object.freeze([
  { sourceIndex: 127, id: "large-opaque-jpeg", reason: "large opaque JPEG" },
  { sourceIndex: 100, id: "pathological-alpha-96", reason: "post-dedup texture 96, RGBA PNG" },
  { sourceIndex: 104, id: "detailed-material", reason: "high-entropy detailed material JPEG" },
  { sourceIndex: 117, id: "high-frequency", reason: "high-sharpness PNG" },
]);

function run(executable, args, { env = process.env } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, {
      cwd: ROOT,
      env,
      shell: false,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${path.basename(executable)} ${args.join(" ")} failed (${code}).\n${stdout}${stderr}`));
    });
  });
}

async function sha256(filePath) {
  return createHash("sha256").update(await readFile(filePath)).digest("hex");
}

async function imageMetrics(referencePath, candidatePath) {
  const reference = await sharp(referencePath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const candidate = await sharp(candidatePath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (reference.info.width !== candidate.info.width || reference.info.height !== candidate.info.height) {
    throw new Error(`Metric dimensions differ: ${reference.info.width}x${reference.info.height} vs ${candidate.info.width}x${candidate.info.height}.`);
  }
  let rgbAbs = 0;
  let rgbSquared = 0;
  let alphaAbs = 0;
  let visibleRgbAbs = 0;
  let visibleSamples = 0;
  const pixels = reference.info.width * reference.info.height;
  for (let pixel = 0; pixel < pixels; pixel += 1) {
    const offset = pixel * 4;
    const alpha = reference.data[offset + 3];
    for (let channel = 0; channel < 3; channel += 1) {
      const delta = Math.abs(reference.data[offset + channel] - candidate.data[offset + channel]);
      rgbAbs += delta;
      rgbSquared += delta * delta;
      if (alpha > 12) {
        visibleRgbAbs += delta;
        visibleSamples += 1;
      }
    }
    alphaAbs += Math.abs(alpha - candidate.data[offset + 3]);
  }
  return {
    rgbMAE: rgbAbs / (pixels * 3),
    visibleRgbMAE: visibleSamples ? visibleRgbAbs / visibleSamples : 0,
    rgbRMSE: Math.sqrt(rgbSquared / (pixels * 3)),
    alphaMAE: alphaAbs / pixels,
  };
}

function fitWithin(width, height, maxSize) {
  const scale = Math.min(1, maxSize / Math.max(width, height));
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
}

async function encodeKTX(referencePath, outputPath, { alpha, mode }) {
  const format = alpha ? "R8G8B8A8_SRGB" : "R8G8B8_SRGB";
  const args = [
    "create",
    "--testrun",
    "--format", format,
    "--assign-oetf", "srgb",
    "--assign-primaries", "bt709",
    "--generate-mipmap",
    "--encode", mode === "etc1s" ? "basis-lz" : "uastc",
    ...(mode === "etc1s"
      ? ["--qlevel", "128", "--clevel", "1"]
      : ["--uastc-quality", "2", "--zstd", "18"]),
    referencePath,
    outputPath,
  ];
  const started = performance.now();
  const output = await run(KTX, args);
  return { durationMs: Math.round(performance.now() - started), ...output };
}

async function extractKTX(inputPath, outputPath, alpha) {
  await run(KTX, [
    "extract",
    "--testrun",
    "--transcode", alpha ? "rgba8" : "rgb8",
    inputPath,
    outputPath,
  ]);
}

async function representativeBenchmark(sourcePath = DEFAULT_SOURCE) {
  await access(KTX).catch(() => {
    throw new Error(`KTX-Software is missing: ${KTX}`);
  });
  await rm(REPRESENTATIVE_ROOT, { recursive: true, force: true });
  await mkdir(REPRESENTATIVE_ROOT, { recursive: true });
  const document = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(sourcePath);
  const textures = document.getRoot().listTextures();
  const rows = [];

  for (const definition of REPRESENTATIVES) {
    const texture = textures[definition.sourceIndex];
    if (!texture?.getImage()) throw new Error(`Representative texture ${definition.sourceIndex} is missing.`);
    const sourceImage = texture.getImage();
    const sourceMetadata = await sharp(sourceImage).metadata();
    const alpha = Boolean(sourceMetadata.hasAlpha);
    const [width, height] = fitWithin(sourceMetadata.width, sourceMetadata.height, MAX_TEXTURE_SIZE);
    const directory = path.join(REPRESENTATIVE_ROOT, definition.id);
    await mkdir(directory, { recursive: true });
    const referencePath = path.join(directory, "reference.png");
    const webpPath = path.join(directory, "baseline.webp");
    const referencePipeline = sharp(sourceImage).toColourspace("srgb");
    if (width !== sourceMetadata.width || height !== sourceMetadata.height) {
      referencePipeline.resize(width, height, { fit: "fill", kernel: "lanczos3" });
    }
    await referencePipeline.png().toFile(referencePath);

    const webpStarted = performance.now();
    await sharp(referencePath).webp({ quality: 82, effort: 4 }).toFile(webpPath);
    const variants = [{
      mode: "webp",
      durationMs: Math.round(performance.now() - webpStarted),
      bytes: (await stat(webpPath)).size,
      metrics: await imageMetrics(referencePath, webpPath),
      sha256: await sha256(webpPath),
    }];

    for (const mode of ["etc1s", "uastc"]) {
      const ktxPath = path.join(directory, `${mode}.ktx2`);
      const decodedPath = path.join(directory, `${mode}-decoded.png`);
      const encoded = await encodeKTX(referencePath, ktxPath, { alpha, mode });
      await extractKTX(ktxPath, decodedPath, alpha);
      const container = readKTX(await readFile(ktxPath));
      variants.push({
        mode,
        durationMs: encoded.durationMs,
        bytes: (await stat(ktxPath)).size,
        metrics: await imageMetrics(referencePath, decodedPath),
        sha256: await sha256(ktxPath),
        mipLevels: container.levelCount,
        pixelWidth: container.pixelWidth,
        pixelHeight: container.pixelHeight,
        supercompressionScheme: container.supercompressionScheme,
      });
    }

    rows.push({
      ...definition,
      sourceMimeType: texture.getMimeType(),
      sourceBytes: sourceImage.byteLength,
      sourceDimensions: [sourceMetadata.width, sourceMetadata.height],
      testDimensions: [width, height],
      alpha,
      colorSpace: getTextureColorSpace(texture),
      slots: listTextureSlots(texture),
      variants,
    });
    console.info(`Representative ${definition.id}: complete.`);
  }
  const report = {
    generatedAt: new Date().toISOString(),
    sourcePath,
    toolchain: { ktxSoftware: "4.4.2", gltfTransform: "4.4.1" },
    settings: {
      maxTextureSize: MAX_TEXTURE_SIZE,
      webp: { quality: 82, effort: 4 },
      etc1s: { qlevel: 128, clevel: 1, mipmaps: true },
      uastc: { level: 2, zstd: 18, rdo: false, mipmaps: true },
    },
    rows,
  };
  await writeFile(
    path.join(REPRESENTATIVE_ROOT, "report.json"),
    `${JSON.stringify(report, null, 2)}\n`,
  );
  console.info(JSON.stringify(report, null, 2));
  return report;
}

function compressedMipBytes(width, height, bytesPerBlock) {
  let total = 0;
  while (true) {
    total += Math.ceil(width / 4) * Math.ceil(height / 4) * bytesPerBlock;
    if (width === 1 && height === 1) break;
    width = Math.max(1, Math.floor(width / 2));
    height = Math.max(1, Math.floor(height / 2));
  }
  return total;
}

function compressedMemoryEstimate(analysis) {
  let astcBytes = 0;
  let etc2Bytes = 0;
  for (const texture of analysis.textureDetails ?? []) {
    if (!texture.width || !texture.height) continue;
    astcBytes += compressedMipBytes(texture.width, texture.height, 16);
    etc2Bytes += compressedMipBytes(
      texture.width,
      texture.height,
      texture.hasAlphaChannel ? 16 : 8,
    );
  }
  return {
    astc4x4WithMipmapsBytes: astcBytes,
    etc2WithMipmapsBytes: etc2Bytes,
    note: "Estimated block allocation; runtime target must be measured in browser.",
  };
}

function geometrySignature(analysis) {
  return {
    nodes: analysis.nodes,
    meshes: analysis.meshes,
    primitives: analysis.primitives,
    storedTriangles: analysis.storedTriangles,
    sceneTriangles: analysis.sceneTriangles,
    sceneReferencedAttributeCounts: analysis.sceneReferencedAttributeCounts,
    bounds: analysis.bounds,
    materials: analysis.materials,
  };
}

async function fullBuild(sourcePath = DEFAULT_SOURCE) {
  await Promise.all([access(KTX), access(GLTF_TRANSFORM_CLI)]);
  await mkdir(ARTIFACT_ROOT, { recursive: true });
  const webpPath = path.join(ARTIFACT_ROOT, "heavy-webp.glb");
  const sourceReadyPath = path.join(ARTIFACT_ROOT, ".heavy-ktx-source.glb");
  const ktxPathA = path.join(ARTIFACT_ROOT, "heavy-ktx2.glb");
  const ktxPathB = path.join(ARTIFACT_ROOT, ".heavy-ktx2-repeat.glb");
  const webpReportPath = path.join(ARTIFACT_ROOT, "webp-transform-report.json");
  const sourceReadyReportPath = path.join(ARTIFACT_ROOT, "ktx-source-transform-report.json");
  const started = performance.now();
  let peakRssBytes = process.memoryUsage().rss;
  const memorySampler = setInterval(() => {
    peakRssBytes = Math.max(peakRssBytes, process.memoryUsage().rss);
  }, 100);
  try {
    console.info("[1/5] Building WebP baseline...");
    const webpStarted = performance.now();
    const webpOptimization = await optimizeModel({
      inputPath: sourcePath,
      outputPath: webpPath,
      reportPath: webpReportPath,
      profile: VIEWER_SAFE_PROFILE,
    });
    const webpBuildMs = Math.round(performance.now() - webpStarted);

    console.info("[2/5] Building lossless resized source for KTX2...");
    const sourceReadyStarted = performance.now();
    const sourceReadyOptimization = await optimizeModel({
      inputPath: sourcePath,
      outputPath: sourceReadyPath,
      reportPath: sourceReadyReportPath,
      profile: { ...VIEWER_SAFE_PROFILE, textureStrategy: "source" },
    });
    const sourceReadyBuildMs = Math.round(performance.now() - sourceReadyStarted);

    const ktxEnvironment = {
      ...process.env,
      PATH: `${path.dirname(KTX)}${path.delimiter}${process.env.PATH ?? ""}`,
    };
    const ktxArguments = [
      GLTF_TRANSFORM_CLI,
      "uastc",
      sourceReadyPath,
      ktxPathA,
      "--jobs", "1",
      "--level", "2",
      "--zstd", "18",
      "--rdo", "false",
      "--rdo-multithreading", "false",
      "--mipmaps", "true",
    ];
    console.info("[3/5] Encoding full UASTC KTX2 model...");
    const ktxStarted = performance.now();
    await run(process.execPath, ktxArguments, { env: ktxEnvironment });
    const ktxBuildMs = Math.round(performance.now() - ktxStarted);

    console.info("[4/5] Repeating KTX2 build for determinism...");
    const repeatArguments = [...ktxArguments];
    repeatArguments[3] = ktxPathB;
    const repeatStarted = performance.now();
    await run(process.execPath, repeatArguments, { env: ktxEnvironment });
    const repeatBuildMs = Math.round(performance.now() - repeatStarted);
    const [ktxHashA, ktxHashB] = await Promise.all([sha256(ktxPathA), sha256(ktxPathB)]);

    console.info("[5/5] Analyzing and validating geometry/material invariants...");
    const [webpAnalysis, ktxAnalysis] = await Promise.all([
      analyzeGLB(webpPath),
      analyzeGLB(ktxPathA),
    ]);
    const experimentalProfile = {
      ...VIEWER_SAFE_PROFILE,
      allowedAddedRequiredExtensions: [
        ...VIEWER_SAFE_PROFILE.allowedAddedRequiredExtensions,
        "KHR_texture_basisu",
      ],
    };
    const validation = await validateCandidate({
      sourcePath: webpPath,
      candidatePath: ktxPathA,
      sourceAnalysis: webpAnalysis,
      candidateAnalysis: ktxAnalysis,
      profile: experimentalProfile,
      projectRoot: ROOT,
      reportPath: path.join(ARTIFACT_ROOT, "validation-report.json"),
    });
    const report = {
      generatedAt: new Date().toISOString(),
      sourcePath,
      strategy: "UASTC level 2, Zstd 18, no RDO, mipmaps, one encoder job",
      toolchain: { ktxSoftware: "4.4.2", gltfTransform: "4.4.1" },
      timings: {
        webpBuildMs,
        sourceReadyBuildMs,
        ktxBuildMs,
        repeatBuildMs,
        totalMs: Math.round(performance.now() - started),
      },
      peakNodeRssBytes: peakRssBytes,
      peakNodeRssNote: "Node process only; native ktx child-process peak is not included.",
      determinism: {
        hashA: ktxHashA,
        hashB: ktxHashB,
        identical: ktxHashA === ktxHashB,
      },
      validation: {
        passed: validation.passed,
        warnings: validation.warnings,
      },
      geometry: {
        webp: geometrySignature(webpAnalysis),
        ktx2: geometrySignature(ktxAnalysis),
        identical: JSON.stringify(geometrySignature(webpAnalysis))
          === JSON.stringify(geometrySignature(ktxAnalysis)),
      },
      webp: {
        fileBytes: webpAnalysis.totalBytes,
        textureBytes: webpAnalysis.textureBytes,
        textureCount: webpAnalysis.textures,
        formats: webpAnalysis.textureFormats,
        decodedBytes: webpAnalysis.estimatedTextureDecodedBytes,
        decodedWithMipmapsBytes: webpAnalysis.estimatedTextureMemoryWithMipmapsBytes,
        optimizationTimings: webpOptimization.timings,
      },
      ktx2: {
        fileBytes: ktxAnalysis.totalBytes,
        textureBytes: ktxAnalysis.textureBytes,
        textureCount: ktxAnalysis.textures,
        formats: ktxAnalysis.textureFormats,
        decodedFallbackBytes: ktxAnalysis.estimatedTextureDecodedBytes,
        decodedFallbackWithMipmapsBytes: ktxAnalysis.estimatedTextureMemoryWithMipmapsBytes,
        compressedGPU: compressedMemoryEstimate(ktxAnalysis),
        requiredExtensions: ktxAnalysis.extensionsRequired,
        sourcePreparationTimings: sourceReadyOptimization.timings,
      },
    };
    await writeFile(
      path.join(ARTIFACT_ROOT, "full-report.json"),
      `${JSON.stringify(report, null, 2)}\n`,
    );
    console.info(JSON.stringify(report, null, 2));
    return report;
  } finally {
    clearInterval(memorySampler);
    await rm(sourceReadyPath, { force: true });
    await rm(ktxPathB, { force: true });
  }
}

const command = process.argv[2] ?? "representative";
if (command === "representative") {
  await representativeBenchmark(process.argv[3] ?? DEFAULT_SOURCE);
} else if (command === "full") {
  await fullBuild(process.argv[3] ?? DEFAULT_SOURCE);
} else {
  throw new Error(`Unknown prototype command: ${command}`);
}
