# Production viewer shell cleanup — 2026-10-07

Local preview only. No deploy, stage, commit/push.

Production-facing changes: only `sketch-controller.js` and `sketch.css`.

- `penDebug=1` creates the existing Pen hit test/Sprint07 panel with full telemetry and developer guide/Undo/Clear controls. Without the exact flag, no aside, telemetry nodes, developer controls or their DOM listeners are created. Guarded UI updates preserve sketch/reference logic when controls are absent. Overlay renderer and existing stylus raycast remain; this is not a renderer/performance redesign.
- A54px floating left rail contains40px Pen/Plane/Section buttons. Pen toggles the existing stylus drawing input, starts armed to preserve prior behavior, and ignores toggles while a stroke is active. Mouse/touch camera navigation unchanged. Plane/Section disabled; no new tools implemented. Hover/focus labels, accessible names and active state. Existing bottom camera toolbar unchanged.
- Appearance audit found original GLB materials/textures and existing neutral environment/tone mapping already match the material-preserving test appearance. Keep that default: exposure1.45, shadow intensity0.8, softness1.07, orientation0/0/0. No new render mode, material override, geometry or lighting change. This preserves the current exported GLB look, not a pixel-identical SketchUp renderer guarantee.

Support files added: `scripts/shell-cleanup-server.mjs`, `scripts/validate-shell-cleanup.mjs`; this document and current handoff updated. Preview overlays only the two UI files on `.wrangler/zoom-rollout/live` production baseline. App/zoom-wheel/zoom-interaction/camera-framing/instancing-camera/HTML remain exact deployed bytes; no auth/cloud/publisher/optimizer changes. Immutable GLBs not processed or edited. Preview is independent of npm preview/dist/current workflow.

## Validation

Heavy and5towers normal URLs: debugDOM count0; rail present; Plane/Section disabled; native material/neutral attributes unchanged. Pen aria-pressed toggles off/on in UI. Both debug URLs display full original panel. Screenshots `.wrangler/shell-cleanup/5towers-normal.png`, `5towers-debug.png`, `heavy-normal.png`, `heavy-debug.png`.

Existing substantive camera harness, local audit flag only, ran12 states each: Perspective/ISO wheel, Reset, confirmed-HIT Face, Face wheel, Face→Perspective→ISO→Perspective. Validator24states PASS: alignment1, valid target/hit, rasterization depth within[-1,1], no lost context, FOV35/1 unchanged, wheel radius decreases, Reset metadata target restored. Both final idle observations30s+, one settle render then final6s zero activity. Evidence `.wrangler/shell-cleanup/evidence/summary.json`. Syntax and scoped whitespace checks PASS.

Heavy logged model-viewer4.0.0 `Mesh is missing primitive index association` during raycast; confirmed HIT/Face/clipping assertions still passed. No null-UI-access errors. This sprint does not diagnose/change mesh associations. Physical S Pen/TabS9 input not tested; rail currently uses existing stylus-only drawing, not mouse painting. Strokes remain local; Undo/Clear stay in developer panel. Debug flags are developer opt-in UI, not an authentication/access restriction. No production-host deployment/test of new shell yet.

## Review URLs

Start/restart with `node scripts/shell-cleanup-server.mjs` (port8407).

Normal heavy: http://localhost:8407/viewer.html?fixture=heavy&model=./regression/heavy/model.glb

Debug heavy: http://localhost:8407/viewer.html?fixture=heavy&model=./regression/heavy/model.glb&penDebug=1

Normal5towers: http://localhost:8407/viewer.html?fixture=5towers&model=./regression/5towers/model.glb

Debug5towers: http://localhost:8407/viewer.html?fixture=5towers&model=./regression/5towers/model.glb&penDebug=1

Only next action: review the local shell layout before preparing a separate two-file UI release bundle. No deployment authorization inferred.
