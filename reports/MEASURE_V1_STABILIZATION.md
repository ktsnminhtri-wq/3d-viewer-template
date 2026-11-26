# Measure V1 stabilization

Verdict: NEEDS FIXES — the local implementation is available for review, but physical-device smoothness and full input-to-display latency are not established; the matched headless profile still showed a ~100 ms frame outlier before and after.

## Baseline and changes
The original Measure V0 had no hover surface raycasts and no live A→B preview. Its distance calculation and label were recomputed on each overlay redraw. Profiling did not establish that raycasting caused the reported lag. The completed overlay also showed 30.25 / 20.13 px post-zoom drift in an initial Heavy test. The updated `measure-controller.js` adds a dashed cursor guide, crosshair, cancels incomplete measurements on exit or tool switch, closes Guide and disables active Pen through existing handlers, caches the final world-space distance, and corrects late endpoint projection drift without a raycast or model render. Final clicks still use precise surface picking. The guide endpoint is screen-space and is not a surface hit or a provisional distance.

## Artifacts
- Heavy current validated artifact SHA-256 `0d1da3b2963b5e329bf36c531daed13052a7eb0f6b417767bef7abd77ea1e679`.
- 5towers validated artifact SHA-256 `f339fea6f0cf119e08350a90305dd1588e2ce1da7305d6fdebdb473fd7593080`.
- School validated artifact SHA-256 `04a44d2f1bb003822c8bd6f16c4b0e95c62652ce7fc5a6639ae4fbb0769ca5a1`.
Each isolated preview serves its own validated `dist/current`. Metadata reports GPU-instancing extension for these artifacts, but the particular clicked triangles were not proven to be GPU instances. Publisher geometry equivalence remains unverified.

## Performance
Same Heavy artifact, 1280×720 DPR1 headless Chrome with software rendering, same pre-A 24-move sequence. Baseline and updated hover raycasts: 0 / 0. Baseline two click raycasts: 5 / 6 ms; updated: 5.6 / 7.2 ms. Baseline active frame intervals: median 16.7 ms, mean 18.26 ms, max 100 ms; updated: median 16.7 ms, mean 18.55 ms, max 100.2 ms. One run each, not evidence of an FPS improvement or causation for the outlier. Baseline had no A→B preview and has no comparable preview latency. On updated Heavy, 24 post-A pointer moves caused zero surface raycasts; 23 event-to-SVG-mutation samples were 0.9–2.4 ms, one 13.9 ms, with observed frame spikes of 33.3/34.3/50/66.7 ms. This is not end-to-end input-to-display latency. CPU/GPU hardware and mobile behavior NOT TESTED. Raw matched profiles: `reports/measure-baseline-qa.json`, `reports/measure-current-qa.json`.

## Browser regression
PASS — Heavy, 5towers and School: two exact surface picks, world-space distance rounded to 0.001 model units; expected/displayed 3.112761/3.113, 299.669640/299.670, 219.355855/219.356 respectively. No assertion of meters is made.
PASS — On all three artifacts, camera target/orbit/FOV unchanged during A/B picks and ten activation cycles; no growth in instrumented window pointer/keyboard listener count. Clear, Escape, Comment, Guide and Section switching tested. This is not a proof of every Sketch gesture or all listener types.
PASS — On all three artifacts, completed endpoints projected within 0.001 px of their saved model-local anchors at settled positions after orbit, wheel zoom, resize and Reset. This measures agreement with the existing projection helper, not independent topology equivalence.
PASS — Browser interaction assertions found no page exceptions; `node --check measure-controller.js` and three existing camera-framing tests passed.
NOT TESTED — physical mouse/device and subjective smoothness; long-duration event lifecycle; explicit per-instance picking under transformed GPU instances; broad ISO/Perspective/Face and zoom-limit matrix; model-specific optimized-versus-original equivalence; complete stylus/Sketch workflows; low-end/mobile performance.

## Review URLs
Heavy: http://localhost:8000/?localReview=1; 5towers: http://localhost:8002/?localReview=1; School: http://localhost:8003/?localReview=1. The local review feature, when present, is separate from Measure.

Tests: `scripts/measure-v1-interaction-qa.mjs`, `scripts/measure-v1-projection-qa.mjs`, `scripts/measure-v1-resize-qa.mjs`, `scripts/measure-qa-profile.mjs`, `scripts/measure-preview-profile-qa.mjs`. No production deployment, source GLB mutation, Publisher changes, stage, commit, merge or push.
