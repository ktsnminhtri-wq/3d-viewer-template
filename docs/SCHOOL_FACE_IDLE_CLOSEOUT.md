# School Face + idle blocker closeout — 2026-10-05

**PASS. Current zoom candidate can be marked FULL PASS for the defined release regression. Deploy remains on hold pending user approval.**

Exact unchanged ZIP SHA256 `a7a01323da2b74bba61f70996a24eeda1bc38df9676966e646d04542fad9c465`; extracted three production files checked against manifest. Same deployed clipping baseline. Only school loaded/tested; no other model or production zoom/clipping file changed. Harness/server/validator local only, excluded from ZIP. No deploy/stage/commit/push.

## Face

Confirmed raycast HIT at screen640,360, model position167.861891404,0.068266750,167.941429184. Standard bubbling/composed dblclick dispatched at the confirmed HIT through existing model-viewer input and real app handler (no direct call to enterFaceView, no camera jump override).

Face alignment dot(camera orbit direction, normalized face normal)=1. Target equals confirmed hit within diagonal×1e-6; finite. Face and Face-wheel mode remain Face, FOV1°. Render hit depth−0.496440/−0.495830 is within[-1,1], model visible, context not lost. Face→Perspective35°, Perspective→ISO1°, ISO→Perspective35° PASS; targets finite, render hit depths valid throughout.

Prior generic Face coordinate520,380 missed school geometry. Confirmed HIT640,360 resolves test coverage without changing production code.

## Exact idle timeline

T=0: final Reset click returns; no further interaction, hit tests, queueRender or test RAF. A250ms timer samples existing scene renderCount; renderer hook observes actual projection and camera-change listener records events.

| Relative time | Observation |
| --- | --- |
| 0.100ms | renderCount delta0, camera events0 |
| 73.300ms | one final camera-change |
| 264.600ms | final frame onBeforeRender hook (frame beginning, not completion time) |
| 2206.200ms | first sample after the slow frame: renderCount delta1, camera events1 |
| 2206.200→32231.000ms | cumulative counts unchanged; zero new render/camera activity for30.025s |

Total idle observation32.231s, well above required2s. One final delayed frame is expected model-viewer settle/dirty render, **not a repeated loop**. No recurring render, camera events, or raycasts after final frame. Do not report the hook timestamp264.6ms as exact CPU/GPU completion time; completion observed by2206.2ms sample.

Evidence `.wrangler/school-blocker/result.json`, `summary.json`; validator `scripts/validate-school-blocker.mjs` PASS. Prior heavy/5towers/small/anchor/clipping/FOV/test/hash results remain valid for this identical candidate. These are production-like local browser checks, not zoom production deployment E2E or a physical TabS9 test.

One next action: user approves rollout of the reviewed new zoom ZIP on the clipping production baseline.
