# Mobile viewer crash diagnosis — 2026-10-08

Diagnosis only; no production/UI/core/model changes, no deploy/stage/commit/push. Completed shell cleanup remains untouched and undeployed. Git status/AGENTS/current handoff read first.

## Reproduction status

| Environment | Evidence | Result |
| --- | --- | --- |
| iPhone / Zalo | User reports heavy interior and “A problem repeatedly occurred” | Reported failure; not independently reproduced. Screenshot text alone does not identify termination reason. |
| Real iPhone / Safari | No device access; iPhone model/iOS/Zalo version and device logs unavailable | UNKNOWN; cannot say Safari also crashes or clears the problem. |
| Desktop | Prior production heavy loaded and camera regression passed2026-10-05; local shell heavy passed2026-10-07 | Desktop success, not iOS assurance. |
| Desktop mobile emulation | Current browser automation runtime failed to start twice after reset; no new runtime report produced | NOT RUN. A narrow desktop viewport/quality=mobile would not reproduce iOS memory/process limits anyway. |

No evidence yet isolates Zalo-specific behavior from model complexity. Compare the same model URL on the same iPhone in Safari/Zalo, then a small model control in each. Capture time of failure and device/OS/app versions. Safari success alone would support an embedded-browser/environment contribution, not disprove the heavy resource risk. Both failing while small passes would strengthen a complexity/driver-pressure explanation.

## Measured data vs estimates

Fresh resource audit of `dist/current/model.glb`:166268368bytes (158.57MiB), SHA2564105a14da4aa3d6e5df07e1cec3d735df102b823f3116f11fde5783b8128860d. Public production metadata output hash/size matches exactly. Embedded image headers read without changing the GLB:812images/textures,17,632,234 encoded image bytes (16.82MiB);915materials,2281primitives. Metadata reports2,122,223 rendered triangles. Most download bytes are not encoded textures; reducing WebP file size alone cannot solve all load memory.

Texture dimensions imply632,678,860bytes (603.37MiB) if decoded as RGBA8; with a full mip chain approximately843,571,813bytes (804.49MiB). Rounded per-image metadata estimate843,572,044 is consistent. Existing older channel-aware estimate481,291,201 decoded /641,721,604 mip bytes is459.0/612.0MiB and assumes3bytes for opaque images. Neither estimate is measured GPU allocation: actual upload formats, reuse, mip behavior, CPU copies and driver allocation differ. RGBA8 is a more conservative planning assumption for WebGL texture pressure. Add geometry/index/instance buffers, GLB/decoder staging, framebuffers, shader/material objects and the sketch overlay's second WebGL renderer. These may overlap in lifetime; do not sum them into a claimed measured peak RAM number.

Metadata already classifies phone risk EXTREME and recommends desktop-only. Its256MiB phone budget is project policy, NOT an Apple documented per-tab limit.

Fresh HTTP/hash checks of seven production viewer assets match deployed zoom baseline, including original sketch controller. Thus completed local cleanup is not the deployed cause. Desktop regression found no lost context; iPhone context loss, JS errors and OS process termination remain UNMEASURED. Heavy previously logged model-viewer primitive association messages during successful raycasts; those alone do not prove the startup crash cause.

Source audit: app assigns model src immediately; existing mobile quality reduces minimum render scale, shadows and overlay DPR. `textureLimitHint:1024` is a hint only; it is not applied to image decoding/resizing/streaming. Smaller viewport/quality therefore does not cap heavy texture allocation. Multiple imported renderers may add pressure, but no evidence establishes them as the dominant allocation.

## Most likely cause

High resource pressure during model initialization (CPU/GPU memory and expensive scene setup), possibly leading to WebKit WebContent/GPU process termination, is the leading hypothesis. It fits the artifact footprint and desktop/mobile difference. It is NOT a confirmed jetsam event, a confirmed GPU OOM, a proven Zalo-only bug, or proof that zoom/clipping caused the failure. Other possibilities include an iOS/WebKit/driver bug, watchdog stall, or embedded-browser integration problem.

[Apple jetsam guidance](https://developer.apple.com/documentation/xcode/identifying-high-memory-use-with-jetsam-event-reports) explains how OS memory-pressure termination can look like a crash. [WebKit memory debugging](https://webkit.org/blog/6425/memory-debugging-web-inspector/) describes memory spikes and abrupt termination on constrained platforms. Device Analytics/JetsamEvent reports plus Web Inspector console/context-loss evidence are needed to distinguish those paths. A killed process may not execute JS error/context-loss handlers; their absence does not disprove memory pressure.

## Minimal solutions evaluated

| Option | Assessment | Rough complexity |
| --- | --- | --- |
| C — metadata-first compatibility screen | Smallest protective change: inspect lightweight metadata BEFORE assigning heavy src on mobile. For known desktop-only/high-risk artifacts show existing thumbnail/static fallback and explain desktop recommendation. Keep desktop load unchanged. Handle absent metadata/errors explicitly. A WebGL check alone is insufficient. Context-loss handler after load cannot prevent process death. | Half to one development day, plus real-device validation. Proposed only. |
| A — separate mobile artifact | Best candidate for usable mobile3D: separate texture-limited artifact, preserve source/desktop geometry and instancing, start with1024/512 texture experiments. Reduction is not uniformly75% since many images already smaller. Geometry/scene setup still heavy; no guarantee until device testing. | Several days including artifact selection, validation and real-device regression; no pipeline implemented now. |
| B — adaptive texture loading | Existing monolithic GLB loads resources together; true deferred texture variants require asset/runtime coordination. Runtime resize after decode can retain dangerous decode peaks. | Medium/high; exceeds this minimal sprint. |
| D — quality/mobile, debug removal, open Safari | Lower shadow/DPR reduces framebuffer/render cost; cleanup reduces UI DOM but not812textures. Safari handoff can be offered as diagnostic/convenience, not guaranteed cure. Global instancing removal would increase cost and is rejected. | Small ancillary changes; insufficient evidence as standalone fix. |

Recommendation: metadata-first compatibility guard/static fallback for high-risk mobile artifacts, while retaining current desktop path. This mitigates known risk without asserting a fully diagnosed device failure. No implementation in this diagnosis.

ONE next action: paired test of heavy and a small control on the same real iPhone in Safari and Zalo, collecting failure timestamps, console/context-loss evidence where available, and matching JetsamEvent/termination reports. This is the blocker to claiming actual root cause/browser specificity.

Evidence `.wrangler/mobile-crash-audit/resources.json`, `live-metadata.json`, `production-checks.json`, `download-head.json`, `download-get.json`. The test API returned404 to HEAD; GET headers were checked separately rather than treating HEAD as model absence. Audit-only temporary server stopped; runtime probe prepared but NOT RUN and no runtime.json exists. Source/GLBs, shell cleanup, camera/zoom and publisher untouched.
