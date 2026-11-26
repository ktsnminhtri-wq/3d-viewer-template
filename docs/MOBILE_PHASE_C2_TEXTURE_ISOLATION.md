# Phase C2 — texture isolation, 2026-10-12

Approved diagnostic artifact only. Original production artifact, pipeline, camera, zoom, clipping, cloud and authentication unchanged. No KTX2, optimization, commit, stage, push or deployment. Existing Phase A/A2/C1 routes preserved. Real iPhone result pending.

## Common runtime and URLs

Both runs use the identical C1 no-overlay viewer HTML and dependencies; only the model query URL changes. Server remains port8420 with hash-verified allowlist.

- CONTROL: http://192.168.1.12:8420/b/viewer-no-overlay.html?model=/shared/heavy/dist/current/model.glb
- EXPERIMENT: http://192.168.1.12:8420/b/viewer-no-overlay.html?model=/shared/heavy-tiny/dist/current/model.glb

## Artifact construction and invariants

`scripts/mobile-phase-c2-prepare.mjs` manually repacks GLB buffer views. It does not invoke an optimizer, publisher or geometry serializer. Each of 812 embedded image views gets a neutral opaque gray4×4 image in its original MIME format (791 WebP,21 JPEG). Images remain separate, with no texture/material deduplication. Buffer views retain their indices, while physical offsets/lengths and total buffer/chunk lengths change to fit smaller images.

Deep equality checks cover ALL JSON except buffers/bufferViews physical layout: images, textures, samplers, materials including every binding, mesh primitives, attributes/accessors, indices, nodes/scene hierarchy, scene selection, node transforms, extensions and instance-accessor references. All2,603 non-image buffer-view payload hashes are identical. No image view is shared with an accessor. Therefore geometry positions/normals/UVs, indices and instance TRS data are byte-identical; resulting geometric bounds and instance counts cannot change from this transformation. Counts retained:2,281 primitives,915 materials,353 instanced nodes,2,866 extension instances,4,794 scene mesh instances; stored/rendered triangles1,676,427/2,122,223. Bounds/camera metadata preserved exactly. Original source/production and all32 prior diagnosis manifest records remain untouched.

Diagnostic metadata updates only output size/hash plus a diagnostic provenance annotation. Original counts/texture/quality signals are deliberately retained to keep Auto quality policy identical between runs; do not use those copied texture estimates as the tiny artifact's resource audit. Tiny estimates are in the C2 report. Camera bounds/target and validation metadata are retained; fresh validation reports are separate.

## Sizes and texture budget

| | CONTROL | EXPERIMENT |
| --- | ---: | ---: |
| GLB |166,268,368 bytes /158.57 MiB|148,666,436 bytes /141.78 MiB|
| Image/texture counts |812 /812|812 /812|
| Image dimensions |Up to2048 px|All4×4|
| Encoded image payloads |17,632,234 bytes|35,623 bytes|
| RGBA8 decoded estimate |603.37 MiB|51,968 bytes /50.75 KiB|
| RGBA8 full mip estimate |804.27 MiB|68,208 bytes /66.61 KiB|

These are estimates, not physical iPhone CPU/GPU measurements; texture-object overhead and all geometry allocations remain. All812 replacement headers and full raster decodes verified4×4. Original GLB SHA256 `4105a14da4aa3d6e5df07e1cec3d735df102b823f3116f11fde5783b8128860d`. Experiment SHA256 `edf9a787f469123b5f0dde93f7c3a1719247b6cbab9ab073825b194e2d888bf0`.

## Validation and unavoidable differences

Khronos gltf-validator reports0 errors/0 warnings for both. It produces informational messages, including unsupported validation of EXT_mesh_gpu_instancing and potentially unused accessors; these exist on both. Instancing preservation is checked independently by exact JSON/data equality. Original1,810 vs experiment1,061 informational messages, partly because tiny textures avoid original image-related advisories. Full reports in `.wrangler/mobile-phase-c2/`.

Appearance/detail and nine original alpha-bearing images are intentionally neutralized; material alpha modes/bindings remain unchanged. Map semantics such as normal/metallic/roughness receive the same neutral pixel rather than original content. This is a broad texture-workload isolation, not a usable mobile model. GLB download/parse footprint shrinks by16.79 MiB, so a pass cannot attribute everything exclusively to GPU residency; decode behavior, pixel content/format paths and allocation peak can contribute. No KTX2/Draco/meshopt was added.

## Desktop checks and files

Preparation support: `scripts/mobile-phase-c2-prepare.mjs`, smoke support: `scripts/mobile-phase-c2-smoke.mjs`; report here. Existing diagnosis manifest gets two allowlisted shared assets. New generated files: tiny model/metadata under `.wrangler/mobile-phase-a/site/shared/heavy-tiny/dist/current/`; `.wrangler/mobile-phase-c2/report.json`, original/experiment validation JSON, previous manifest snapshot, desktop smoke JSON and screenshots. Server script and both viewer pages unchanged; server restarted to load the additional entries.

Desktop-only context observation is the same lightweight C1 check; it creates no WebGL context and is never served to iPhone. Smoke checks HTTP hashes, heavy load, matching canonical camera/bounds/quality, orbit/wheel, ISO/Perspective/Reset, resize and idle, requiring one context and no overlay on both. Desktop screenshots verify original versus neutralized appearance. Pinch is a physical-device step, not desktop-certified.

## iPhone protocol and decision

Completed desktop result: **PASS** for CONTROL and EXPERIMENT;34/34 served HTTP hashes match. One WebGL2 context, no sketch canvas/global/controller requests on both, zero JS errors. Initial camera/target/bounds/quality identical; both show the heavy geometry and pass camera controls, resize and idle. EXP screenshot visually confirms neutral replacement textures. No iPhone result claimed.

Same Wi-Fi, keep laptop awake and internet connected for CDN. Safari portrait, one test tab at a time. Three alternating pairs: CONTROL→EXPERIMENT, EXPERIMENT→CONTROL, CONTROL→EXPERIMENT. Close the tab after each run and pause30 seconds; use new tabs. Wait up to180 seconds. Record variant/start time/full display?/failure percentage/elapsed time/message or Safari freeze/reload/exit. A180-second timeout is distinct from an explicit crash.

If loaded: idle30s, orbit10s, pinch in/out3 times, ISO→Perspective→Reset, idle30s. No Pen/Guide. EXP consistently passes while CONTROL crashes: texture workload is significant, not proven sole cause or measured OOM. Both crash: geometry/scene initialization or other resource pressure next. Both pass/mixed: repeat controlled conditions. STOP and await real-device results before any fix.
