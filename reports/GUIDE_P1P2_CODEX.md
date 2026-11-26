# Guide P1/P2 — Codex report
- Changed `extrudedGuideFrame`, `createGuideFromDrawGesture`, `beginGuideSelection`, `createFaceGuideFromHit`, and guide intersection / pointer handlers.
- Added source menus, source/state hooks, axis snap, edge-on rejection, and controller-level source metadata for the legacy store.
- `node --test scripts/guide-extrude.test.mjs`: PASS (3 tests).
- `node --check sketch-controller.js`: PASS.
- `node scripts/guide-p1p2-smoke.mjs`: PASS for 5towers and heavy; sources, tapped origins, edge-on rejection, no page errors.
- `node scripts/ui-v1-camera-review.mjs`: PASS: 5towers and heavy, 12 phases each (24 states total).
- NOT TESTED: edge-on recovery after orbit, full guide interaction regression, physical S Pen, real tablet.


## Follow-up
- Fixed UTF-8 instruction; verified no BOM, CRLF only, and all remaining ?? are JavaScript operators.
- Floor-anchored Draw projects the end ray to the anchor height and constructs a vertical wall; picker shows each source label.
- `node --test scripts/guide-extrude.test.mjs`: PASS (5 tests, including ISO X and diagonal floor cases).
- `node --check sketch-controller.js`: PASS.
- `node scripts/guide-p1p2-smoke.mjs`: PASS on 5towers; all labels, edge-on rejection and recovery after 60-degree orbit, no page errors.
- 24-state camera harness not rerun (camera code unchanged). Physical S Pen and real tablet not tested.

## Follow-up 2
- Floor walls now stand on the anchor height; guide anchor metadata exposes bottom, center, or no line.
- Camera-change refresh uses the ray through the guide origin; picker changes request rendering.
- `node --test scripts/guide-extrude.test.mjs`: PASS (5 tests).
- `node scripts/guide-anchor-smoke.mjs`: PASS on 5towers: floor bottom, anchor, and no-pen recovery after 60-degree orbit; no page errors.
- `node --check sketch-controller.js`: PASS. Camera harness not rerun; physical S Pen and tablet not tested.
