# Mobile Compatibility Sprint 01 — Phase A

## Phase A2 — heavy interior

User reports iPhone 12 Safari fully displayed 5towers in both A and B. This does not establish heavy compatibility or completion of the three-pair protocol.

- Heavy A: http://192.168.1.10:8420/a/viewer.html?model=/shared/heavy/dist/current/model.glb
- Heavy B: http://192.168.1.10:8420/b/viewer.html?model=/shared/heavy/dist/current/model.glb

Shared heavy assets are byte-exact copies of the validated `dist/current` artifact. Existing metadata assertion passes, model size/hash match metadata output, GLB header/declared length match, and the model hash matches the prior diagnosis record. GLB: 166,268,368 bytes (158.57 MiB), SHA256 `4105a14da4aa3d6e5df07e1cec3d735df102b823f3116f11fde5783b8128860d`. Metadata: 8,241 bytes, SHA256 `8dc8067e63aabfe54caba9434de914169473c8b7aec066eaaa6d4a119332dcc1`.

All 29 prior manifest records remain identical; two heavy records added. Diagnosis server reloaded its allowlist on the same port/binding; viewer A/B, dependencies and 5towers routes unchanged. Source GLB/metadata remain unchanged. Preparation script: `node scripts/mobile-phase-a2-prepare.mjs`. Desktop smoke: `node scripts/mobile-phase-a-smoke.mjs --heavy`; evidence uses `heavy-` prefix and preserves the 5towers report. Browser observations retain canceled model requests separately; successful model load and full-size HTTP 200 are required. No injected instrumentation.

Heavy desktop A/B PASS: model display, metadata bounds, orbit/wheel, ISO/Perspective/Reset, short idle and B Plane open/close. 31/31 served asset HTTP/hash checks PASS, allowlist checks PASS, CDN dependency hashes identical, canonical bounds identical, zero JS errors. Screenshots visually checked. HTTP HEAD for heavy GLB/metadata returns 200 and exact lengths. Evidence: `.wrangler/mobile-phase-a/heavy-desktop-smoke.json`. This is desktop Chrome only; no iPhone heavy result claimed.

Use the same three-pair Safari procedure below, allowing up to 180 seconds for heavy load. Record load timeout separately from an explicit Safari error, reload or tab termination. Stop an individual run on failure; capture time, step and exact message before closing its tab. Await user iPhone heavy results before further diagnosis.

Prepared 2026-10-11. Diagnosis sandbox only; no viewer edits or injected instrumentation, no heavy test, no optimization, deploy, staging, commit or push.

- A: http://192.168.1.10:8420/a/viewer.html?model=/shared/dist/current/model.glb
- B: http://192.168.1.10:8420/b/viewer.html?model=/shared/dist/current/model.glb
- Restart from project root: `node scripts/mobile-phase-a-server.mjs` (port 8420, bind 0.0.0.0). Existing listeners are not stopped or replaced. Keep laptop awake. LAN address may change after reconnecting Wi-Fi.

## Baseline and verification

A is the exact pre-UI-v1 rollout snapshot, version `2c16cfb3-0a4e-4c7e-9097-ac80b390ee9a`. B is the exact rollout site snapshot, version `05729448-a946-435b-be6f-a8e9ef915604`; all 14 included B assets freshly matched live production SHA256. Viewer HTML remains byte-identical. Only styles.css, sketch.css, sketch-controller.js differ; viewer-shell.js exists only in B. No working-tree viewer assets are used.

Both use one shared immutable copy of the production public 5towers model and metadata, obtained by read-only GET. Model: 10,253,484 bytes; SHA256 `cdae1153cd5f9aa3825097277535b340f8e626fb924fae358995118a8bb62a05`. Metadata SHA256 `12dccfe833105ae09a6d90fb93f11ec9d5fe2348aa2aa3eb8448e079b0da692b`. The shared URL ends in /dist/current/model.glb so both unchanged metadata resolvers find the same metadata.json.

Full hashes: `.wrangler/mobile-phase-a/manifest.json`. HTTP SHA256 checks: 29/29 PASS. Server verifies hashes at startup, serves only manifest routes, accepts GET/HEAD only, has no directory listing, write endpoint, live reload or model selection/processing. Source artifacts and original snapshots remain untouched.

Desktop Chrome automated smoke A/B PASS: model load, metadata canonical bounds, orbit, wheel, ISO, Perspective, Reset and short idle observation; B Plane open/close PASS. No JS errors or failed requests. Initial orbit/target/canonical bounds equal. Browser-loaded model-viewer 4.0.0, Three 0.174.0 module and core hashes identical A/B. Original CDN URLs remain unchanged; internet access is required. Evidence: `.wrangler/mobile-phase-a/desktop-smoke.json`, `a-desktop.png`, `b-desktop.png`. No physical iPhone PASS claimed.

## iPhone procedure

Use Safari, same Wi-Fi, portrait orientation, one diagnosis tab at a time. Record iOS version. Run three pairs in order A→B, B→A, A→B. Close the diagnosis tab between individual runs, wait 15 seconds, then open the next URL in a new tab. Keep other conditions unchanged.

Each run: note start time; wait up to 60 seconds for load; if loaded, leave idle 30 seconds, orbit for 10 seconds, pinch in/out three times, ISO→Perspective→Reset, then wait 30 seconds. Do not use Pen/Guide or switch apps in this first matched test.

Record `pair / A or B / start time / loaded? / crash step / seconds until failure / exact message`. Safari's repeated-problem page, unexpected reload or tab/browser exit are crash/termination symptoms. A blank canvas or freeze should be recorded separately with duration; the viewer error panel is a load error. A connection failure before any UI appears is LAN reachability failure, not a viewer crash. Capture a screenshot of a failure before closing the tab.

If unreachable, keep the server/laptop running, check same Wi-Fi and local-network permission if prompted. Windows Firewall or Wi-Fi client isolation may need investigation; no firewall changes were made. Await iPhone results before Phase B.
