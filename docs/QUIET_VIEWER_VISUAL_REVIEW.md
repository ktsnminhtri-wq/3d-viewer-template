# Quiet Architectural Viewer — local visual polish, 2026-10-08

Status: CSS candidate prepared; VISUAL REVIEW PENDING. No deploy/stage/commit/push, no release bundle. Existing24-state technical regression remains historical evidence for unchanged behavior, not a new responsive/physical-device PASS.

Changed viewer files in this sprint: styles.css and sketch.css only. Added scripts/visual-polish-server.mjs and this review note. Existing sketch-controller.js byte hash unchanged from sprint start; app.js, instancing-camera.js and camera-framing.js hashes unchanged. Preview uses deployed engine/zoom/clipping assets with CSS and existing cleanup controller overlay. No materials/lighting/geometry/display-preset edits; no mobile-crash implementation or cloud/pipeline changes. penDebug=1 gate and Plane/Section disabled behavior unchanged.

## Presentation

- Shared translucent off-white surface, subtle shadow,18px container radius, charcoal active state.
- Rail and bottom controls use44px minimum targets; rail glyphs and camera action glyphs20px/1.6px stroke. Camera icons rendered by CSS masks; original text/IDs/handlers retained.
- Desktop/tablet action labels retained. At640px and below Reset/Rotate/Fullscreen labels are visually clipped while remaining accessible; Perspective uses existing short label. FOV value remains visible. Existing accessible names still need browser verification.
- Safe-area padding additive to12px desktop /8px mobile; narrow-screen FOV popover centered above toolbar. Rail moves to top inset for heights below360px. Hover styling limited where practical, visible focus and reduced-motion override. No sidebar or new function.

## Review matrix and blocker

Intended checks: desktop1280×720, tablet landscape1180×820, tablet portrait820×1180, mobile portrait390×844, plus320px width stress case. For each: normal/debug panel, rail/button state, toolbar fit, FOV popover, Face indicator, safe-area clearance and nonoverlap, accessible labels and touch targets.

All current visual/browser checks are PENDING. CUA browser runtime fails to start (“system cannot find the path specified”), as in the prior session. No new screenshots or DOM/layout measurements obtained. No real tablet/iPhone testing. CSS target sizes and breakpoint rules are source-reviewed intentions, not measured browser behavior. Do not certify responsive PASS or publish this candidate until visual review can run.

Before desktop screenshot from the completed cleanup: `.wrangler/shell-cleanup/5towers-normal.png`; it is BEFORE polish, not a new after capture. Exact before CSS preserved `.wrangler/visual-polish/before/styles.css` and `sketch.css`. After screenshots unavailable; do not substitute rendered mockups for actual screenshots.

Local server8409 returns200 for normal HTML, after CSS and preserved before CSS. Syntax/whitespace checks passed; protected JS hash comparison passed. Server left available for manual review, restart with `node scripts/visual-polish-server.mjs` if needed.

## Exact local links

After5towers: http://localhost:8409/viewer.html?model=./regression/5towers/model.glb

Before5towers: http://localhost:8409/viewer.html?model=./regression/5towers/model.glb&visual=before

Debug after: http://localhost:8409/viewer.html?model=./regression/5towers/model.glb&penDebug=1

After heavy: http://localhost:8409/viewer.html?model=./regression/heavy/model.glb

Before heavy: http://localhost:8409/viewer.html?model=./regression/heavy/model.glb&visual=before

Next: complete the four-viewport visual review and before/after captures when browser automation is available; then wait for user UI approval before packaging. No release readiness claim.
