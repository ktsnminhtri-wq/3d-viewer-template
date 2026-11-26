export const VIEWER_SAFE_PROFILE = Object.freeze({
  name: "viewer-safe",
  maxTextureSize: 2048,
  colorTextureQuality: 82,
  // 67 maps to libwebp effort 4. On the 4096px alpha bottleneck it retained
  // quality 82 while cutting encode time from 64.4s to 2.6s.
  webpEffort: 67,
  textureConcurrency: 1,
  // Keep an already-valid JPEG/PNG when WebP saves less than 2%. Mixed glTF
  // image formats are valid and supported by model-viewer.
  minimumTextureSavingsRatio: 0.02,
  preserveRenderedTriangles: true,
  // Applied only to LARGE/HIGHLY_FRAGMENTED paths. Production framing uses the
  // validated world bounds from metadata instead of model-viewer's internal
  // EXT_mesh_gpu_instancing bounds.
  runtimeInstancing: true,
  minimumInstanceCount: 2,
  // Join static opaque triangles that share one material across the whole
  // scene (all classes except SMALL). Rendered triangles are unchanged.
  staticTriangleMerge: true,
  allowedAddedRequiredExtensions: Object.freeze([
    "EXT_texture_webp",
    "EXT_mesh_gpu_instancing",
    "KHR_mesh_primitive_restart",
  ]),
});
