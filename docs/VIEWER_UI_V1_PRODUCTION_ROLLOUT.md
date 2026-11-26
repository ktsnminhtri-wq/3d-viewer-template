# Viewer UI v1 rollout — 2026-10-11

**Final status: DEPLOY PASS / PRODUCTION SMOKE PASS. Rollback not required.**

User authorized the exact approved ZIP, not a working-tree build. No Git staging, commit or push. Only the frontend asset worker `tri-labs-app` was deployed; Cloud API, R2, D1, authentication, models and processing code were not modified. A read-only SELECT found existing READY public projects for smoke testing; no models were uploaded.

## Deployment receipt

- Deployment ID: `63d4cfc9-4e83-4a5a-8198-54d481b9e9d5`
- Version ID: `05729448-a946-435b-be6f-a8e9ef915604` at100%
- Created: `2026-10-11T11:22:51.987616Z` / **2026-10-11 18:22:51 UTC+07**
- Previous version: `2c16cfb3-0a4e-4c7e-9097-ac80b390ee9a`, confirmed active before rollout.
- Approved ZIP: `dist/viewer-ui-v1-release/viewer-ui-v1-payload.zip`
- ZIP SHA256: `e2ef0ec5faa04c23f2d273fe0812c0a093e2577545ed707070d07170a7c4516c`

Preflight checked the ZIP hash before extraction/use, and all24 live baseline asset hashes plus the absent new helper. No drift. The complete production asset manifest and existing headers/router were retained; only the approved four-file overlay was applied. Wrangler confirmed **4 uploaded /21 reused**. Postdeploy all25 HTTP/hash checks PASS.

| Uploaded asset | SHA256 |
| --- | --- |
| styles.css | `33e9689688d91e56328bffa3351973729038da8abfff008560b18f0d22f8ba01` |
| sketch.css | `71450cbe3d20174e9a20c22d0043c2616a14997a0e505d61c9390cc8f0f4c669` |
| sketch-controller.js | `08a099e1e8d7c0ad94d224f74fa6a057e27cb338af015abe0ebc26ea3224bb08` |
| viewer-shell.js | `b07c838ab944eb779fbae428ab27cf8416d5ebf934570a7d89c4c0fdc1c454f3` |

The other21 assets remain byte-for-byte unchanged, including app.js, camera-framing.js, instancing-camera.js, zoom-wheel.js, zoom-interaction.js, viewer-quality.js, lighting JSON/HDR, HTML and auth/cloud assets. No reports, test scripts, debug measurement harnesses, screenshots or GLBs were deployed. All hashes and structured deployment history are recorded under `.wrangler/ui-v1-rollout/`.

## Production smoke

Browser checks run on **app.tri-labs.com**, fetching real deployed viewer assets. Existing public model URLs are used for5towers and heavy. Public project-link checks separately verify both existing READY project redirects, model loads and UI. Local Playwright with installed Chrome provides desktop and simulated390×844 mobile viewport checks; no physical device claim.

- Public share5towers: https://app.tri-labs.com/view.html?project=965a4424-7302-447d-8096-0f9bc9f46c7d
- Public share heavy: https://app.tri-labs.com/view.html?project=5c4db633-ae01-4bc7-b668-62be9e2d20ab
- Normal viewer URLs reached via those redirects PASS; no login required for the public shares.
- Both shares PASS desktop and simulated mobile load, ISO/Perspective/Reset, normal debug absent and contextual Plane panel fits.
- `penDebug=1` PASS on a real public5towers model, including debug Guide creation delegation.
- Detailed Pen/Plane→Guide creation, offset, Model/Guide switch and Undo/Clear PASS for both real remote models on the production host. No local model intercept was used in the final run.
- Camera PASS12 states per model,24 total: Perspective/ISO wheel, Reset, Face View/wheel and returns between modes. FOV35/1 remained stable, target/depth valid, Face alignment1.0 and no WebGL context loss.
- Idle:5towers30.149s/heavy30.475s, each1 final settle render and zero events in the final6s. No recurring activity.
- Detailed results: `live-smoke.json`, `share-mobile-smoke.json`, `evidence/summary.json`.

An initial test with a local5towers fixture was superseded by the real public model run. The first detailed-run harness timed out because its button was clicked before asynchronous metadata initialization registered its handler; the test now explicitly waits for harness-ready before clicking. This was a test orchestration correction only. No production implementation was changed or assertion removed.

Browser-only instrumentation is injected into the automation page, never uploaded. Local artifacts: `deployment.json`, `deployments.json`, `share-mobile-smoke.json`, `live-smoke.json`, camera evidence and screenshots. The heavy test capability URL is retained privately in the local test folder, not published in this report.

## Rollback

Critical regression criteria: viewer initialization failure, lost/broken camera/zoom/clipping, Pen/Guide actions failing or public share/viewer navigation failing due to this release. The confirmed previous Cloudflare version is available for rollback; the documented three-file rollback ZIP restores prior styles.css/sketch.css/sketch-controller.js and excludes the new helper from the asset manifest. It retains the deployed zoom/clipping baseline and all other assets. See `VIEWER_UI_V1_RELEASE_BUNDLE.md`.

Rollback **not executed**: no critical regression detected. No production code was adjusted after deployment. Previous version and rollback ZIP remain available. No commit or push.
