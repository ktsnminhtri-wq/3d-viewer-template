# Phase B — heavy resource diagnosis, 2026-10-11

Read-only artifact audit and existing evidence review. No experiments, optimization, new mobile artifacts, viewer/pipeline changes, deployment, staging, commits or pushes. Phase A diagnosis server unchanged.

## Evidence

User real-device results: iPhone 12 Safari 5towers A/B PASS; heavy A/B stalls near 80%, then reloads/crashes. Desktop heavy A/B and Galaxy Tab S9 heavy PASS. No evidence singles out UI v1; common resource pressure is the leading direction. Jetsam, GPU termination, watchdog and exact failing phase remain unconfirmed.

Fresh audit output: `.wrangler/mobile-phase-b/resources.json`. Source GLB SHA256 `4105a14da4aa3d6e5df07e1cec3d735df102b823f3116f11fde5783b8128860d`, metadata SHA256 `8dc8067e63aabfe54caba9434de914169473c8b7aec066eaaa6d4a119332dcc1`, both unchanged and consistent with Phase A2. Only GLB JSON, buffer references and embedded image headers were read; no full raster decode or GPU benchmark performed.

## Budget (MiB = 1,048,576 bytes)

| Component | Data / estimate | Meaning |
| --- | ---: | --- |
| GLB response | 158.57 MiB | Actual file size; includes geometry and encoded images |
| JSON / BIN | 2.24 / 156.32 MiB | Measured chunk lengths; parser may copy BIN and views |
| Encoded images | 16.82 MiB | 812 images: 791 WebP, 21 JPEG, 9 with four channels |
| CPU decoded images | 603.37 MiB | RGBA8 scenario for all images resident, not measured Safari RAM |
| GPU texture level zero | 603.37 MiB | RGBA8 scenario; old desktop runtime reported all 812 as RGBA8 |
| GPU textures with full mip chains | 804.27 MiB | Exact per-level dimension estimate; old 4/3 estimate 804.49 MiB |
| Attributes | 125.54 MiB | Logical bytes of unique referenced accessors |
| Indices | 13.86 MiB | Logical bytes; view storage differs slightly due to padding |
| Unique geometry/index/instance buffer views | 139.51 MiB | Actual storage footprint, not runtime RSS |
| Runtime instance matrices | 0.175 MiB | 2,866 instances across 353 instanced nodes × 64 bytes; estimate |
| Overlay RGBA color plane | ~1.26 MiB at 390×844 DPR1 | Illustration only; depth, MSAA, compositor and driver allocations extra |
| JS/material/shader/framebuffer/driver overhead | Unmeasured | 915 materials, 2,281 primitives, scene/cache/clones and WebGL contexts |

Decoded image distribution by largest side: 680 images ≤512 contribute 23.42 MiB; 70 in (512,1024] contribute 195.73 MiB; 62 in (1024,2048] contribute 384.22 MiB. Only five are exactly 2048×2048; many other large images are non-square. No image exceeds 2048. Encoded bytes do not predict resident texture size.

The old channel-aware 459.00/612.00 MiB decoded/mip estimate assumes three bytes for opaque images; it is not a measured GPU budget. Project phone budget 256 MiB is policy, not an Apple per-tab limit. CPU decoded images, GPU textures, response/BIN copies and geometry can overlap. Illustratively, if the response, separate geometry CPU buffers, all decoded images and separate GPU geometry/textures coexist, accounting approaches 1.8 GiB before other overhead. This is a scenario, not measured peak or additive physical memory on Apple's shared-memory architecture. Sharing, retention, alignment, disposal and driver copies require device evidence.

## Load phases

1. Download/assemble ArrayBuffer: 158.57 MiB response plus possible temporary chunk storage.
2. Parse JSON/BIN and buffer views: geometry accessors/scene/instancing setup can retain additional copies. No Draco or meshopt compression extensions are present, so a geometry decompressor is not the leading explanation.
3. Create image objects and decode 812 JPEG/WebP images: concurrent decoded surfaces can dominate CPU/shared memory; retained bitmaps/Blobs and encoded views add overlap.
4. Prepare/cache/clone scene: scene objects and materials add cost; clones do not automatically imply duplicated geometry or all textures.
5. First rendering: GPU buffers, texture upload, mip generation, shader compilation and framebuffers add pressure or long stalls. Some activities overlap rather than forming strictly separate stages.

Model-viewer 4.0.0 maps network progress to 0.8 within its cache loader, then preparation to 0.9; the outer model-load activity uses another 0.95 factor and environment activity also contributes. ProgressTracker is heuristic. Thus ~80% is consistent with post-download work but cannot identify decode versus upload versus scene setup from the UI alone. Local 4.0.0 source and the tagged upstream source were inspected; no stage timing was added.

## Existing KTX2 evidence

Reviewed existing full and runtime reports under `experimental/ktx2-prototype/artifact/`, without rerunning builds. UASTC level2/Zstd18/no RDO/mipmaps preserves reported geometry and material counts. File grows to 245.50 MiB. Estimated ASTC4×4 texture mip allocation 201.69 MiB; ETC2 estimate 105.16 MiB (format/alpha dependent, not an iPhone measurement). Existing Windows Chrome hardware run observed 811 BC7/BPTC textures and one RGBA8 fallback (CMYK JPEG). Cold first usable frame: WebP 10.154s, KTX2 13.068s. Repeat model transfer remained nonzero; only transcoder cache hit. Visual screenshot comparison invalid in that old benchmark; no iPhone ASTC/peak-memory validation exists. Node build RSS is offline tooling memory, not browser load peak. KTX2 is informative but adds transfer/transcode confounds, so it is not the first clean isolation experiment.

## Ranked hypotheses and at most three proposed experiments

1. **Texture decode/upload/mip residency — high relative confidence.** 603–804 MiB texture scenarios and device differential support it; no confirmed OOM. Proposed later: diagnostic runtime replaces image sources with tiny neutral images BEFORE decode, while preserving geometry, instancing, texture slots and the downloaded original GLB. Do not merely remove maps after load. Requires a verified loader hook/test-only bundle; original baseline remains the control. A pass implicates texture path (including decode/driver behavior), not GPU memory alone. No hook/variant created now.
2. **Geometry/scene setup, copies, or WebKit/instancing path — medium.** ~139.5 MiB geometry, 2,281 primitives and 915 materials can create allocation/stall pressure. Instancing matrices alone are small; removing instancing can increase memory. Proposed later if needed: within a matched diagnostic loader, selectively withhold geometry creation/upload while explicitly keeping the same image decode/upload workload. A pass implicates geometry/scene interaction. Omitting nodes without forcing original texture work is confounded. Highest implementation cost; not first.
3. **Overlay/second WebGL context as threshold contributor — lower.** Present in A and B, allocated at startup even with no strokes. Proposed FIRST: on a separate test-only viewer route, do not load/initialize sketch controller at all, so its renderer/context never exists. Keep original heavy bytes, metadata, main viewer, camera, zoom, clipping, lighting and quality identical. Hide canvas or disable Pen is insufficient. Use existing B as control. Low implementation cost and strongest cheap control without touching model data. Pass means overlay/lifecycle contributes at the resource threshold; continued crash weakens it as a necessary cause, not proof of zero overhead. No variant created now.

## User evidence after approval

Three matched pairs: existing heavy B vs future B-without-overlay, alternate order, one tab at a time, same iOS/orientation/network; prioritize startup before any interactions. Record whether fully visible, time and percentage before failure, exact reload/crash message, then short idle/orbit if loaded. Keep 5towers as the existing successful control.

No Mac required now: note exact local failure time and inspect iPhone Settings → Privacy & Security → Analytics & Improvements → Analytics Data for matching JetsamEvent/WebContent/GPU reports. Names and availability vary with iOS. Relevant fields include timestamp, selected/victim process, reason, footprint/pages and pageSize when present. Merely listing a process in a JetsamEvent does not mean it was killed. Missing logs do not exclude resource pressure. A Mac later enables Safari Web Inspector console/network/memory timeline; it can change behavior, so preserve uninspected control runs. JS context-loss handlers may never execute if the process is killed.

References: [model-viewer 4.0.0 loader](https://github.com/google/model-viewer/blob/v4.0.0/packages/model-viewer/src/three-components/CachingGLTFLoader.ts), [WebKit memory inspection](https://webkit.org/blog/6425/memory-debugging-with-web-inspector/), [Apple Jetsam guidance](https://developer.apple.com/documentation/xcode/identifying-high-memory-use-with-jetsam-event-reports), [Apple crash and device logs](https://developer.apple.com/documentation/xcode/diagnosing-issues-using-crash-reports-and-device-logs).

STOP: wait for experiment approval. No new device experiment has been run in Phase B.
