# Phase C1 — overlay initialization isolation, 2026-10-12

Approved diagnosis only. No production, GLB, camera/zoom/clipping/quality, cloud/auth/publisher changes. No staging, commits, pushes or deployment. Real iPhone outcome pending.

## Variants and exact difference

CONTROL is the unchanged Phase A2 Heavy B: UI v1 version `05729448-a946-435b-be6f-a8e9ef915604`. EXPERIMENT uses the same asset directory and shared heavy GLB/metadata. Only one script tag in a new HTML file changes:

```diff
- <script type="module" src="./sketch-controller.js?v=sprint07"></script>
+ <script type="module" src="./viewer-shell.js"></script>
```

Directly loading the unchanged viewer-shell helper preserves its top-level camera-control grouping and hint lifecycle, which CONTROL reaches via the controller import. The experiment never evaluates sketch-controller: its canvas creation, WebGLRenderer constructor, stroke/Guide store, input handlers, resize/load listeners and later render callbacks cannot run. There is no replacement controller, deferred import, lazy initialization, CSS hiding or Pen-disable workaround. Existing sketch CSS remains identical. The overlay-specific Three 0.174.0/spatial modules are not imported in the experiment; main model-viewer dependency and all retained viewer assets are unchanged. Tool rail/Pen/Guide are absent as a consequence of bypassing the controller. This isolates the whole overlay/controller subsystem, not context allocation alone; a positive result needs follow-up to distinguish those costs.

A static audit found no sketch imports/secondary renderer creation in the experiment's remaining application modules. The HTML replacement is reversible exactly; preparation asserts restoring the old script tag reconstructs CONTROL byte-for-byte.

## Files touched in C1

New source/support files:

- `scripts/mobile-phase-c1-prepare.mjs`
- `scripts/mobile-phase-c1-smoke.mjs`
- `docs/MOBILE_PHASE_C1_OVERLAY_ISOLATION.md`

Only existing file updated: `.wrangler/mobile-phase-a/manifest.json` (one route appended; all 31 original records unchanged).

New generated artifacts:

- `.wrangler/mobile-phase-a/site/b/viewer-no-overlay.html`
- `.wrangler/mobile-phase-c1/phase-a2-manifest.json` (pre-C1 manifest snapshot)
- `.wrangler/mobile-phase-c1/manifest.json`
- `.wrangler/mobile-phase-c1/desktop-smoke.json`
- `.wrangler/mobile-phase-c1/control-desktop.png`
- `.wrangler/mobile-phase-c1/experiment-desktop.png`

Existing Phase A/A2 fixtures, release snapshots, production-facing working-tree files and server script are unchanged. Existing diagnosis server was no longer running; the same server script was started on port8420 with the extended allowlist. Current Wi-Fi address is 192.168.1.12 (previous .10 changed).

## Hashes

- CONTROL HTML: `4603061976586cc894c9f78e6cd6340ea7cccf251ca88ba488e62cf38d596f02`
- EXPERIMENT HTML: `c780f1a8034e9fc1b5cdc72ed9e344c22979d9aa7a75afaa6b8d8552c9581c72`
- Shared heavy GLB: `4105a14da4aa3d6e5df07e1cec3d735df102b823f3116f11fde5783b8128860d` (166,268,368 bytes)
- Shared heavy metadata: `8dc8067e63aabfe54caba9434de914169473c8b7aec066eaaa6d4a119332dcc1`

Full per-asset hashes are in the C1 manifest. Preparation verifies all Phase A2 local records, and all B viewer records against verified rollout preflight. Both HTML files use exactly the same shared model URL and metadata resolution. Server verifies each allowlisted file hash at startup and serves no injected scripts or live reload.

## Desktop verification method

`node scripts/mobile-phase-c1-smoke.mjs` checks all served HTTP hashes and loads CONTROL/EXPERIMENT with heavy in separate fresh Chrome contexts. It tests load, canonical metadata bounds, orbit/wheel, ISO/Perspective/Reset, viewport resize and idle. Initial camera/target/bounds/quality are compared. Desktop-only getContext observation calls the original function once, returns its result unchanged, keeps only weak identity references and small scalar records; it never creates a context. This observer is injected by Playwright only for verification and is absent from every served asset and the iPhone pages. Requests/DOM/global state additionally verify absence of the overlay subsystem. No device memory or performance claim follows from this test.

## iPhone URLs and procedure

Desktop result: **PASS** for both variants; 32/32 HTTP asset hashes match. CONTROL observed two distinct WebGL2 contexts (main viewer + sketch-overlay); EXPERIMENT observed exactly one (main viewer) after load, navigation, resize and idle. EXPERIMENT has no overlay canvas, no sketch global, and no controller/spatial-module/overlay Three requests. Both retain three presentation camera groups, matching initial orbit/target/canonical bounds/quality, zero JS errors and successful ISO/Perspective/Reset. Screenshots visually verified. Pinch remains a real-device check; no iPhone PASS claimed.

- CONTROL: http://192.168.1.12:8420/b/viewer.html?model=/shared/heavy/dist/current/model.glb
- EXPERIMENT: http://192.168.1.12:8420/b/viewer-no-overlay.html?model=/shared/heavy/dist/current/model.glb

Keep laptop awake/server running, same Wi-Fi, internet available for the original CDN dependency. Use Safari portrait orientation and one diagnosis tab at a time. Three alternating pairs: CONTROL→EXPERIMENT, EXPERIMENT→CONTROL, CONTROL→EXPERIMENT. Close each run's tab and pause30 seconds before the next new tab; avoid background/app changes during a run. Wait up to180 seconds to load. Timeout/freeze and explicit reload/crash must be recorded separately.

If visible: idle30 seconds, orbit10 seconds, pinch in/out3 times, ISO→Perspective→Reset, then idle30 seconds. No Pen/Guide interaction. Record `pair / variant / local start time / full display? / percentage at failure / elapsed seconds / Safari behavior`. Capture failure message before closing the tab. Keep iOS version, orientation and other conditions fixed.

Both crash: overlay is unlikely to be the sole cause; texture isolation next. Experiment consistently passes while control crashes: overlay/controller/context overhead contributes and warrants further isolation. Mixed: repeat controlled conditions; no conclusion yet. STOP after preparation and wait for iPhone results.
