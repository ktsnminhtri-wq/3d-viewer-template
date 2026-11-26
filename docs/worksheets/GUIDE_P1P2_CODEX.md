# Worksheet — Codex: Guide extrude + axis guides (P1 + P2)

**Level:** FAST · **Worktree:** not needed (main tree, existing uncommitted work — never `git add -A`)
**Runs in parallel with:** Antigravity UI worksheet (`GUIDE_UI_ANTIGRAVITY.md`). Antigravity owns `sketch.css`; you must not edit it.

## Rules
- Read `AGENTS.md` first. No commit, push, deploy, R2/D1 or production changes.
- Do not modify any GLB, `dist/current`, Publisher, camera/zoom/clipping files (`app.js`, `instancing-camera.js`, `camera-framing.js`, `zoom-*.js`), or `sketch-spatial-model.js`.
- Files you may edit: `sketch-controller.js` only. Test scripts may be added under `scripts/`.
- Keep the existing single Guide store (`references.createTracePlane`), `activeTracePlaneId`, `setActiveDrawingSupport`, offset, picker, Undo/Clear and double-tap align unchanged in behavior.

## Background
`beginDrawGuideDraft` (`sketch-controller.js:614`) uses `viewPlaneFrame()`, so a Draw Guide is always **screen-parallel** at the hit depth; the drawn line only rotates in-plane axes (`createGuideFromDrawGesture`, `:648`). Target behavior (Feather-style): the drawn line is **extruded along the view direction** into a plane that contains the line.

## Task P1 — Extrude Draw Guide
1. In `createGuideFromDrawGesture`: line direction `L = end − start` (model space). View direction `V` = current camera forward in model space. Guide normal `N = normalize(L × V)`; `xAxis = normalize(L)`; `yAxis = N × xAxis`.
2. Architectural snap (tolerances as named constants):
   - If `|N · worldUp| < sin(8°)` → force vertical wall: remove the up component of N and renormalize.
   - If `L` (horizontal component) is within 5° of model X or Z axis → snap to that axis.
   - Keep a stable up-facing `yAxis` for vertical walls.
3. Origin = midpoint of start/end; `width = max(lineLength × 1.2, guideSize() × 0.25)`; `height = guideSize()`. `sourceType: "extrude"`.
4. Degenerate case (|L × V| ≈ 0 or screen length < 14 px) → existing "Draw a longer line" message.
5. Keep old behavior as an explicit option `data-guide-source="screen"` (sourceType `"draw"`).

## Task P1b — Edge-on guard
- While drawing a stroke on a Guide, if the angle between the camera ray and the plane is < 10°, reject samples (no NaN/Infinity/far points), show instruction `Xoay camera để vẽ lên Guide`, and set `planeControls.dataset.guideState = "edge-on"`; clear to `"ready"` once the angle is valid.
- Newly extruded guides are edge-on by construction: show the same instruction immediately. No auto camera move.

## Task P2 — Axis guides from one tap
New sources, each needing one model tap (reuse the From Face hit flow):
- `horizontal` — plane normal = world up, origin at hit (floor/ceiling at that height).
- `wall-x` — normal = model X axis through hit; `wall-z` — normal = model Z axis through hit.
- From Face: if hit normal is within 5° of a world/model axis, snap to it.

## DOM contract (shared with Antigravity — do not rename)
Inside the existing `[data-guide-menu]` add buttons, plain text labels, no inline styles:
`data-guide-source="draw"` (now extrude, label "Draw"), `"face"`, `"horizontal"`, `"wall-x"`, `"wall-z"`, `"screen"`.
State hooks on `#planeControls`: `data-guide-state="idle|picking|drawing|edge-on|ready"`, and `data-guide-source-active="<source>"` while a creation is pending. Keep every existing `data-*` attribute and the debug-panel delegation working.

## Acceptance criteria
1. ISO top-ish view: line drawn on a floor → vertical guide containing that line; angle error < 0.5° after snap.
2. Edge-on: no stroke points accepted, instruction shown; after orbiting ≥ 10° drawing works.
3. Horizontal / Wall X / Wall Z guides pass through the tapped point (distance < 1e-6 × diagonal).
4. Existing From Face, Offset, picker, Undo/Clear, double-tap align, Pen gating, Escape cancel unchanged.
5. Heavy + 5towers fixtures: create/draw/orbit/Reset PASS; run the existing 24-state camera harness **once** at the end. No page errors.
6. Unit test for the plane math (normal, snapping, degenerate input) as `scripts/guide-extrude.test.mjs` runnable with `node --test`.

## Report (≤ 25 lines)
Changed functions, test commands + results, anything NOT TESTED (physical S Pen, real tablet). Save as `reports/GUIDE_P1P2_CODEX.md`.
