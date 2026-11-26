# Publisher merge QA and collaborative review checkpoint — 2026-11-14

## Publisher: BLOCKED — insufficient evidence

HEAD: 7978e059446dc5bcfec4afc64eb4ac559ee8c9b2; one active worktree, with extensive pre-existing uncommitted changes. Publisher implementation files were not edited.

Heavy Interior baseline `.wrangler/publisher-cleanup-20261018/outputs/heavy/model.glb`: 166,268,368 bytes, SHA-256 `4105a14da4aa3d6e5df07e1cec3d735df102b823f3116f11fde5783b8128860d`, metadata reports 2,281 draw calls. Candidate `dist/current/model.glb`: 169,687,120 bytes, SHA-256 `0d1da3b2963b5e329bf36c531daed13052a7eb0f6b417767bef7abd77ea1e679`, metadata reports 1,237 draw calls. Both metadata identify source SHA-256 `4072209d38f2c89defbcb86ef89c827142452ac5477f590715d09ed15a308840`. A verified copy of the baseline and metadata is in `.wrangler/review-stable-qa/dist/current`. Metadata describes near-equal bounds and equal triangle counts, but these do not prove equivalence.

Six isolated deterministic tests passed: existing static-triangle tests exercise positions, UV, material grouping, blended exclusion, mirrored winding, animation and direct instancing exclusion; lines and triangle instancing tests pass. An independent Three.js inverse-transpose test passed for rotated non-uniform and mirrored scales. Skinning and morph exclusions are visible in source, but are not independently tested here. Full geometry and tangent/material equivalence on the actual artifacts, static merge fallback under all unsupported cases, and matching old/new Viewer regression matrices were not verified. The stated FPS and frame-time gains were not independently reproduced. No conclusion about mobile performance.

## Review: NEEDS FIXES

Stable local preview: http://localhost:8001/?model=./dist/current/model.glb (LOCAL DEMO / UNSAVED, cleared on reload). The preview serves only its own validated `dist/current`. Screenshots: `reports/local-review-panel.png` and `reports/local-review-marker-arrow.png`.

On the new artifact, the real local browser test passed placement, note/arrow, open/close, orbit, wheel zoom and switching to Measure; marker projection errors were 0.018 px initially, 0.019 px after orbit, 0.013 px after zoom. The same browser test passed on the stable artifact with errors 0.018 / 0.019 / 0.013 px, no page exceptions or failed localhost asset responses. The saved local coordinate, rather than a separately sampled hit, is used as the test reference. A timer-driven overlay correction now draws directly when the current camera projection has moved, avoiding a pending-frame scheduling issue observed on the stable model. These are same-artifact checks, not proof of anchor equivalence between artifacts.

The existing isolated API/auth suite passed 13 tests using an in-memory SQLite database and signed test identities, including owner grant/revoke, anonymous and other-user denial, comments/replies, revision mismatch and version conflicts. Two independently authenticated browser accounts and an isolated persistent collaboration backend were not available for this run; real two-user synchronization, reload persistence and post-revocation writes in the browser are BLOCKED / NOT TESTED. No production services were used.

Other model comparisons, resize, revision/reload restoration, all tool-switch combinations, recenter suppression, Section visibility, Face View and full camera regressions remain NOT TESTED. Mobile touch placement remains unsupported. Job IDs are treated conservatively as distinct revisions; no automatic cross-artifact anchor remapping occurs. No production deployment, production D1/R2 writes, staging, commits or pushes were performed.
