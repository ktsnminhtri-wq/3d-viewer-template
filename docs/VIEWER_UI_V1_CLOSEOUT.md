# Viewer UI v1 — local closeout (2026-10-11)

Status: technical checks PASS; visual approval pending. Local only. No deploy, staging, commit or push.

2026-10-11 follow-up: Plane → existing Guide integration supersedes the inactive Plane and earlier proposed controller/CSS hashes below. Section remains inactive. See `PLANE_GUIDE_INTEGRATION.md`; the combined four-file UI scope requires integration review before packaging.

## Scope and final behavior

- Neutral rail/toolbar share spacing, radius, icon weight and restrained surface/shadow. Pen remains the existing stylus tool; Plane and Section remain disabled.
- Camera controls form three accessible groups: View Mode, Lens, Actions. Existing IDs, listeners and camera implementation are retained.
- Tooltips are hidden initially, enabled for fine-pointer hover or keyboard focus, and suppressed after touch input. Native duplicate rail titles are removed.
- Hint dismisses on first interaction or eight seconds after load. It is positioned independently so dismissing it does not move a button between pointerdown and click.
- Portrait screens up to 900px put the rail at the safe-area-aware upper left to avoid covering the centrally framed model. Phone camera actions use icons; controls retain accessible labels/titles.
- Main buttons, FOV presets and slider touch area are at least 44px. Existing safe-area offsets are retained. No sidebar or new feature.
- Normal URL does not create debug panel DOM. `penDebug=1` retains the debug tool.
- SketchUp-like appearance is unchanged: no edits to materials, lighting, quality or geometry.

## Exact sprint files

Production-facing:

1. `styles.css` — toolbar groups, quiet surfaces, responsive spacing, fixed-position hint relationship and FOV touch area.
2. `sketch.css` — rail surface, tooltip states and portrait placement.
3. `sketch-controller.js` — import the presentation-only module and initialize rail input state. No drawing algorithm edits in this sprint.
4. `viewer-shell.js` — new presentation-only group/hint/tooltip helper; no renderer import, camera mutations or RAF.

Local verification/support only:

- `scripts/ui-v1-server.mjs`
- `scripts/ui-v1-review.mjs`
- `scripts/ui-v1-camera-review.mjs`
- `scripts/ui-v1-sketch-review.mjs`
- this document

Earlier local Shell Cleanup/Quiet polish changes in the three shared production files remain part of the proposed UI payload. The workspace also has many unrelated pre-existing changes; those are excluded.

## Evidence and regression

Playwright with installed Chrome ran locally with user authorization. These are simulated viewport/input tests, not physical iPhone, iPad, Tab S9, mouse-feel or stylus tests.

| Check | Result |
| --- | --- |
| Desktop 1280×720 | PASS |
| Tablet landscape 1180×820 | PASS |
| Tablet portrait 820×1180 | PASS |
| Phone portrait 390×844 | PASS |
| Narrow phone 320×568 | PASS |
| Normal debug absent, three groups, default tooltip hidden | PASS all five |
| Toolbar fits, no horizontal overflow, rail/toolbar do not overlap | PASS all five |
| Visible main buttons ≥44px; FOV panel fits; disabled placeholders | PASS all five |
| Touch Pen toggle and no sticky tooltip | PASS simulated touch viewports |
| Desktop Pen hover tooltip | PASS |
| Synthetic pen stroke / disabled / re-enabled; debug flag gating | PASS |
| Heavy camera/zoom/clipping | PASS 12 states |
| 5towers camera/zoom/clipping | PASS 12 states |
| Syntax and existing math/context/burst/clipping tests | PASS |
| Protected camera/appearance/GLB hash comparison | unchanged |

Camera checks use the exact deployed zoom/clipping asset mirror (`.wrangler/zoom-rollout/live`) with only the four UI files overlaid. Face alignment is 1.0 for both models, valid targets and stable mode FOV; Reset returns to canonical target. Each has one settle render and zero events in the final six seconds of a 30-second idle window. No WebGL context loss.

Raw local evidence: `.wrangler/ui-v1/layout.json`, `sketch.json`, `evidence/summary.json`, individual heavy/5towers reports. Before/after screenshots for all five sizes are `.wrangler/ui-v1/<viewport>-before.png` and `-after.png`. Before means the immediately preceding Quiet polish UI snapshot, not an older production screenshot. The black thin marks visible in the fixture images are already present before this sprint; no model changes were made.

Safe-area CSS is audited; actual device browser chrome and nonzero native safe-area insets remain untested. Mobile heavy-model crash diagnosis is outside this sprint.

## Local review URLs

- Normal: http://localhost:8410/viewer.html?fixture=5towers&model=./regression/5towers/model.glb
- Debug: http://localhost:8410/viewer.html?fixture=5towers&model=./regression/5towers/model.glb&penDebug=1
- Before: http://localhost:8410/viewer.html?fixture=5towers&model=./regression/5towers/model.glb&ui=before
- Heavy: http://localhost:8410/viewer.html?fixture=heavy&model=./regression/heavy/model.glb

Run `node scripts/ui-v1-server.mjs` to restart this dedicated preview. It serves immutable fixtures and deployed camera assets without publishing or optimizing them. Do not include `audit=1` in visual review URLs.

## Minimal viewer-only release proposal

After visual approval, prepare a payload containing only `styles.css`, `sketch.css`, `sketch-controller.js`, `viewer-shell.js`. Existing deployed HTML already loads the controller, so the new helper is imported without changing HTML or app.js. No models, auth/cloud, worker, pipeline, camera/zoom files, reports, harness, logs or screenshots in the payload. Recheck hashes against the production asset manifest before packaging.

Next action only: user reviews the local UI and gives visual approval. No further design iteration is planned unless an acceptance issue is identified.
