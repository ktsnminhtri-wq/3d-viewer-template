# Plane → existing Guide — 2026-10-11

Local integration; visual review pending. No final release bundle, deploy, stage, commit or push.

Final technical result: **PASS** on both heavy and 5towers after the scale correction, with 24 camera states PASS. This is local simulated verification, not real-device certification.

## Audit of the existing Guide

The controller already had one spatial reference store, `activeTracePlaneId`, drawing support `{type,id}`, Guide meshes, plane-relative stroke coordinates and offset state. Existing functions create a Guide from a model hit/normal or a screen-space drawn line, activate it, offset it, intersect it for drawing and render it while the camera orbits. The surface/plane drawing switch and stroke Undo/Clear were only accessible in the opt-in debug panel. Creation input was stylus-only; the previous Guide button reactivated only the most recently created Guide. No existing public picker was found.

Both creation functions, plane frame/axes, plane intersection, Guide geometry/material and stroke engine are retained. `sketch-spatial-model.js` is byte-identical to the deployed asset. Twelve core Guide/sketch function bodies were compared with the pre-sprint snapshot and remain unchanged.

## Wiring

- Plane is enabled and toggles a compact contextual panel. Its selected/expanded state describes the panel; Pen's pressed state still means the existing stylus input is armed. Section remains disabled.
- With no Guide, Plane opens the existing New Guide choices. With a Guide, it activates the existing Guide drawing support. Model switches back to model-surface drawing. Switching support does not change the camera.
- New Guide, From Face, Draw Guide, offset, Undo and Clear bind to the existing handlers. Debug buttons delegate to those same handlers and mirror their state. There is no second Guide store or engine.
- A select lists the existing store's Guides. Selection changes `activeTracePlaneId` and uses the existing `setActiveDrawingSupport`; it restores visibility using the existing store API.
- Explicit Guide creation accepts mouse, touch and pen. Only the pending creation gesture is captured before native navigation. Normal mouse/touch orbit remains available outside creation. Stylus stroke drawing remains unchanged; mouse/finger painting was not added.
- Closing Plane, pressing Escape from its controls or selecting Pen cancels pending creation. A guide/stroke gesture already in progress prevents tool toggling.
- Context controls are hidden unless Plane is selected, have at least 44px touch targets and scroll on a constrained viewport. No permanent sidebar.

## Required narrow scale correction

The heavy instanced fixture exposed a pre-existing Guide defect: raw `getDimensions()` produced diagonal **1,200,590.1919m**, while validated metadata gives **18.41558948m**. The old overlay therefore used a roughly 24m surface offset and a roughly 2,401m minimum drawn-guide length, making an ordinary screen gesture fail with “Draw a longer line”.

`updateSurfaceOffset` now reads the already deployed `window.__instancingCamera.getBounds()` when its source is validated metadata, and reacts to the existing `viewer-canonical-bounds` event. The same old sizing/threshold/offset formulas use the correct diagonal. Public dimensions remain the fallback. No adapter, camera, clipping, zoom or framing code was changed. This corrects scale for the existing Guide and sketch overlay, without a new plane engine.

## Regression evidence

Local Playwright/installed Chrome tests use immutable heavy/5towers fixtures and the deployed camera/zoom asset mirror, overlaid with current UI files. All input/device checks are simulated; physical mouse feel, stylus and mobile devices remain untested.

- Guide workflow: From Face by mouse; Draw Guide by mouse; select an earlier Guide; stylus stroke on Guide; Model switch and model stroke; Undo/Clear; camera orbit with Guides present; touch From Face; Reset and camera matrix with Guides still present.
- Additional 5towers input checks: synthetic touch Draw Guide; offset moves the same reference and synchronizes debug UI; debug Undo/Clear; closing Plane cancels pending creation; Pen off/on drawing gating.
- Layout: desktop 1280×720, tablet landscape 1180×820, tablet portrait 820×1180, phone 390×844 and narrow phone 320×568. Panel fits, targets ≥44px, normal debug DOM absent, Section disabled. Debug creation/support delegation and panel Escape were tested.
- Camera harness: Perspective/ISO wheel, Reset, confirmed-hit Face View, Face wheel, Face→Perspective→ISO→Perspective and idle settle. It runs with the created Guides retained.
- Syntax, 18 existing zoom/clipping math/context/burst tests and protected camera/appearance/GLB hashes checked.

| Model | Guide create/select/draw/Model/Undo/Clear/orbit | Perspective/ISO/Face/Reset/wheel | Idle |
| --- | --- | --- | --- |
| 5towers | PASS | PASS 12 states; Face alignment 1.0 | 30.522s, 2 settle renders, zero events in final 6s |
| Heavy | PASS after scale correction | PASS 12 states; Face alignment 1.0 | 30.375s, 1 settle render, zero events in final 6s |

Both retained three Guides through the camera matrix. Targets stayed finite, hit depths remained within the render clip range, FOV stayed 35°/1° in Perspective/ISO, wheel dolly and canonical Reset passed, and neither lost its WebGL context. All five layout tests, debug delegation, supplementary input checks and Pen gating passed. No page errors were recorded in the workflow/layout checks.

Results and screenshots are in `.wrangler/plane-guide/`; final status is recorded in `results.json`, `ui-results.json`, `input-results.json` and heavy/5towers camera evidence. Initial heavy Draw failure was diagnosed before applying the scale correction, and is retained as diagnostic evidence rather than claimed as a passing run.

## Remaining limitations

- Stroke drawing is stylus-only. Mouse/touch create and select Guides and navigate; they do not paint strokes.
- Guides/strokes are in-memory and disappear on reload. No persistence, export, rename, deletion, multi-selection or new visibility UI is added.
- Clear removes strokes and keeps Guides; Undo removes the latest stroke, not Guide creation.
- The finite blue Guide preview is not a hard drawing boundary; existing plane intersection semantics are preserved.
- Existing touch double-tap Guide alignment and direction constraints are retained, but this sprint does not certify them on a real device. Alignment has the existing Perspective/ISO guard.
- Instanced Guide scale relies on validated metadata through the deployed bounds adapter. Without valid metadata, the existing public-dimensions fallback can still be inaccurate for instanced assets.
- The adapter's model-viewer 4.0.0 internal bridge remains unchanged and must be revalidated on library upgrade. No library upgrade.

## Changed files and release scope

This sprint changes only production-facing `sketch-controller.js` and `sketch.css`. Supporting files: `scripts/plane-guide-review.mjs`, `scripts/plane-guide-ui-review.mjs`, `scripts/plane-guide-input-review.mjs`, this report, UI closeout annotation and handoff status.

Combined Viewer UI v1 proposal still has exactly four production files: `styles.css`, `sketch.css`, `sketch-controller.js`, `viewer-shell.js`. The proposed controller/CSS must now include this integration and supersede the earlier UI-only hashes. Existing deployed dependencies are `sketch-spatial-model.js`, `viewer-quality.js`, Three 0.174.0 and the canonical bounds adapter (`instancing-camera.js` / `camera-framing.js`, model-viewer 4.0.0). No extra dependency asset, HTML, app.js or camera payload is required. No bundle has been prepared.

## Local preview

- 5towers: http://localhost:8410/viewer.html?fixture=5towers&model=./regression/5towers/model.glb
- Heavy: http://localhost:8410/viewer.html?fixture=heavy&model=./regression/heavy/model.glb
- Debug: append `&penDebug=1` to either URL.

Start/restart via `node scripts/ui-v1-server.mjs`. Click Plane → From Face and click/tap visible geometry, or New Guide → Draw Guide and drag from visible geometry. Use a stylus to draw; choose Model to return to model drawing. Click Plane again to close controls without removing the Guide.

Next action only: review the local Plane/Guide integration before any final release packaging.
