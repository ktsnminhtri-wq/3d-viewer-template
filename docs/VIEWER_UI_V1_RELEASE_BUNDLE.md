# Viewer UI v1 production release bundle — 2026-10-11

**Final candidate PASS — awaiting approval.** No deploy, stage, commit or push. Approved Plane/Guide implementation is unchanged.

## Production baseline and scope

Read all 24 known assets directly from `https://app.tri-labs.com` during preparation. HTTP 200 and SHA256 matched the deployed zoom/clipping baseline (version reference `2c16cfb3-0a4e-4c7e-9097-ac80b390ee9a`). The new `viewer-shell.js` path returned 404 before release. This verifies current asset bytes; the version reference comes from the prior rollout record rather than a new control-plane version query.

The ZIP is an **asset overlay**, not a standalone site. It contains exactly four root files, no directories, reports, tests, artifacts, GLBs, cloud/auth, worker or pipeline code:

| File | Bytes | SHA256 |
| --- | ---: | --- |
| styles.css | 13165 | `33e9689688d91e56328bffa3351973729038da8abfff008560b18f0d22f8ba01` |
| sketch.css | 8950 | `71450cbe3d20174e9a20c22d0043c2616a14997a0e505d61c9390cc8f0f4c669` |
| sketch-controller.js | 84505 | `08a099e1e8d7c0ad94d224f74fa6a057e27cb338af015abe0ebc26ea3224bb08` |
| viewer-shell.js | 1915 | `b07c838ab944eb779fbae428ab27cf8416d5ebf934570a7d89c4c0fdc1c454f3` |

ZIP: `dist/viewer-ui-v1-release/viewer-ui-v1-payload.zip`

SHA256: `e2ef0ec5faa04c23f2d273fe0812c0a093e2577545ed707070d07170a7c4516c`

All payload and extracted bytes match the approved working files. The assembled candidate preserves the other 21 production assets byte-for-byte, including app.js, clipping bridge/helper, both zoom assets, appearance/quality/lighting assets, HTML, spatial store, cloud/auth and legal assets. Model fixtures remain immutable. Baseline, payload hashes, dependency audit and rollback hashes are in `dist/viewer-ui-v1-release/manifest.json`, outside the ZIP.

## Dependency and load-order audit

Existing `viewer.html` loads styles.css and sketch.css, pinned model-viewer 4.0.0 as a module, app.js as a module, deferred instancing-camera.js and sketch-controller.js as a module. No HTML edit is required. Project-link entry redirects to the configured viewer URL; its assets are unchanged.

The browser parses the viewer DOM before deferred/module execution. The sketch module resolves Three 0.174.0, sketch-spatial-model.js, viewer-quality.js and the new viewer-shell.js. Dependencies execute before the sketch module body. The helper moves existing camera DOM controls without changing IDs/listeners, installs presentation-only hint handling and exports rail setup. It does not wait for or mutate camera state and adds no RAF.

Remote modules complete asynchronously; there is no assumption that app.js or the bounds adapter finishes first. The adapter waits for custom-element definition and model load, reads validated metadata and emits `viewer-canonical-bounds`. The overlay listens to that event and reads the adapter's existing bounds for the approved Guide scale correction. With no valid metadata, the original dimensions fallback remains. The adapter and model-viewer 4.0.0 internal bridge are preserved exactly; library upgrades still require bridge revalidation.

All local imports resolve in the candidate. model-viewer 4.0.0, Three module and its relative three.core.js dependency returned HTTP 200. Existing lighting JSON and HDR asset remain in the baseline and unchanged. Browser regression verifies actual initialization/use rather than only static import matching.

## Diff review

Compared fresh production bytes with the ZIP extraction; full review is `.wrangler/ui-v1-release/review.diff` (excluded from payload).

- styles.css: approved Quiet UI spacing, icons, semantic toolbar groups, responsive targets, restrained surfaces and independent hint placement.
- sketch.css: rail, tooltip states, portrait placement and contextual Plane controls.
- sketch-controller.js: debug creation behind penDebug=1/null guards; existing stylus Pen toggle; Plane contextual UI and shared Guide actions/picker/debug delegation; explicit Guide creation input routing; approved overlay scale read from the existing canonical bounds adapter.
- viewer-shell.js: presentation-only grouping, hint dismissal and tooltip input state.

No new camera/clipping/zoom, renderer, appearance, optimizer, auth/cloud or model edits. The existing Guide geometry/stroke engine and spatial store are reused. Pre-existing localhost test helpers and opt-in debug routines already present in the production sketch controller are retained as part of the approved implementation; no external regression harness or artifact is injected into the payload.

## Candidate validation

The server on port 8411 serves a fresh production-asset candidate overlaid with files **extracted from this ZIP**, never the mutable working copies. Test harness is injected only with `audit=1` and is not a release file. Current evidence lives under `.wrangler/ui-v1-release/`.

- Extracted JavaScript syntax, ZIP entries, approved-file hashes, baseline preservation and dependency checks PASS.
- 18 zoom/clipping math/context/burst tests PASS.
- Five simulated layouts PASS: desktop 1280×720, tablet landscape 1180×820, tablet portrait 820×1180, phone 390×844 and narrow phone 320×568. Plane panel fits, touch targets ≥44px, Section disabled and normal debug absent.
- Pen enabled/disabled/re-enabled and penDebug=1 gating PASS.
- Debug Guide creation/support state delegates correctly; touch Draw Guide, offset, debug Undo/Clear and close-cancels-creation PASS in simulation.
- Heavy and 5towers Guide create/select/draw, Model switch, Undo/Clear and orbit PASS. Overlay diagonal equals canonical bounds (18.41558948m heavy; 506.09101629m 5towers).
- Both retain three Guides through 12 camera states each: Perspective/ISO wheel, Reset, confirmed-hit Face View, Face wheel and return between modes. Face alignment 1.0, valid targets/depth, fixed FOV35/1, no WebGL context loss. Total 24 states PASS.
- Idle: 5towers30.411s with2 settle renders; heavy30.611s with1 settle render. Both have zero events during the final6s, no recurring loop.

The local wrapper initially used an incorrect relative path for its final validator import after browser checks finished. The wrapper path was corrected, and the standalone validator ran successfully on the same newly saved heavy/5towers evidence. No candidate file was changed or test assertion bypassed.

Tests use local Playwright/installed Chrome and simulated input. No claim of physical iPhone/Tab S9/stylus certification. Guide limitations remain as documented in `PLANE_GUIDE_INTEGRATION.md`: stylus strokes, in-memory state, Clear keeps Guides, no new deletion/export/Section features and metadata dependency for reliable instanced scale.

## Rollback plan

Rollback ZIP: `dist/viewer-ui-v1-release/viewer-ui-v1-rollback-payload.zip`

SHA256: `fc97f05355679e747ed98cc291c7347a816e7466a3006fc47fe04938995696f8`

Contains only the exact three pre-release production files: styles.css, sketch.css, sketch-controller.js. If a deployed UI causes initialization failure, broken Pen/Guide/navigation or an unacceptable layout regression, restore these three and remove viewer-shell.js from the deployed asset manifest, while preserving all other current baseline assets and deployment settings. Rollback does not revert zoom/clipping or models. It intentionally returns to the previous production UI, including its always-visible debug panel. An available exact pre-rollout Cloudflare version may instead be restored after confirming it is the captured baseline version.

Deployment, if approved later, must assemble the complete current asset manifest and apply only these four replacements/addition; never deploy the four-file ZIP as the entire site. Recheck live hashes immediately before rollout to detect baseline drift, record the actual pre-rollout version, and run production heavy/5towers smoke afterward. No rollout is authorized yet.

## Review URLs

- http://localhost:8411/viewer.html?fixture=5towers&model=./regression/5towers/model.glb
- http://localhost:8411/viewer.html?fixture=heavy&model=./regression/heavy/model.glb
- Debug: append `&penDebug=1`.

Restart with `node scripts/ui-v1-release-server.mjs`. Next action only: user approves the exact ZIP/hash for rollout.
