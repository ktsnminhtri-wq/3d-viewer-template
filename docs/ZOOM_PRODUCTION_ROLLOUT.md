# Zoom production rollout — 2026-10-05

User approved production rollout. Deployed only the reviewed three-file overlay from `dist/desktop-zoom-clipping-release/viewer-zoom-clipping-baseline-payload.zip`; old zoom bundle not deployed. No stage/commit/push.

Production version: `2c16cfb3-0a4e-4c7e-9097-ac80b390ee9a`, replacing clipping version `05f0ca0e-f8e4-4064-9504-38cdf27015f0`.

ZIP SHA256: `a7a01323da2b74bba61f70996a24eeda1bc38df9676966e646d04542fad9c465`.

| Changed file | SHA256 |
| --- | --- |
| app.js | 2d27523f0fb7038887dd8de7f76ab21190eefe9306d17b3231f59f281931baa7 |
| zoom-wheel.js | 520cc1a47607956ec09b2001a1f88856dd1ed51e1ae313d4ac299af7471fc3fc |
| zoom-interaction.js | 442b1e37c0c6452c24d069957b08342fc4c51ecf60edb78fd2c934ba27548ca6 |

Fresh predeploy baseline matched all 22 existing served assets and authenticated deployment history. Wrangler uploaded exactly three changed/new assets, reused21. Postdeploy24 served assets HTTP200/hash PASS. All21 unchanged assets preserved, including camera-framing.js, instancing-camera.js, model-viewer4.0.0 HTML, auth/cloud/legal/lighting. Same deployed headers/router. Camera hunks within app.js preserved by prior inverse-hunk byte review, rerun PASS. Working-tree app/cloud files not built or deployed.

## Regression

Freshly downloaded, hash-verified production assets served on a local isolated mirror, immutable heavy/5towers/school GLBs; local measurement harness not deployed. Twelve camera states per fixture: Perspective wheel, ISO wheel, Reset, confirmed-hit Face, Face wheel, return to Perspective/ISO/Perspective. All36 states PASS: face normal alignment1, target equals confirmed hit, finite target, valid actual render projection depth, no context lost, stable default FOV35/1, radius decreases on wheel, Reset center matches initial metadata center. Final Reset settles with one frame only; final6s zero activity after30s+ observation.

| Fixture | Result | Idle observation | Final camera event / render hook |
| --- | --- | --- | --- |
| 5towers | PASS | 30.5132s | 5ms / 12.7ms |
| heavy | PASS | 30.4637s | 1ms / 2.8ms |
| school | PASS | 32.5412s | 82.2ms / 267.6ms |

Hooks mark frame start, not CPU/GPU completion. One settle frame followed by no recurring activity is acceptable per approved school criteria.

Heavy additionally tested directly on production host with the existing public-capability R2 URL: loaded, desktop wheel in Perspective/ISO, visible-geometry double-click entered Face, Face wheel, return Perspective, Reset PASS; Perspective35° remained stable. Screenshot `.wrangler/zoom-rollout/heavy-production.jpg`.

5towers and school quantitative checks are production-asset mirror tests, not live-host model E2E. No current public model URL for them was recovered/verified in this turn; no models uploaded. Synthetic measurement does not certify physical mouse feel or TabS9.

## Rollback

`legacyZoom=1` on the same fresh production mirror skips zoom-wheel import and restores native wheel. 5towers12 states PASS including Face/return/Reset/clipping; Perspective FOV35→33.3596825477 and ISO1→0.9395070088. Native Face FOV also changes1→0.9395070088, expected lens behavior. Default wheel instead keeps FOV35/1 and dollies. Validator explicitly distinguishes native rollback FOV from default requirements; no payload changes to obtain PASS.

Receipts `.wrangler/zoom-rollout/deployment.json`; measurements `.wrangler/zoom-rollout/evidence/summary.json`. Scripts/harness/docs stay local, no debug reports/test artifacts deployed. Old bundle unchanged.
