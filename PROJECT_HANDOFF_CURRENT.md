# Project Handoff

Cập nhật: 2026-10-04 · Project: `D:\3d-viewer-template`.
Đọc tài liệu này và `AGENTS.md` trước khi sửa code. Đây là trạng thái hiện tại, không phải lịch sử sprint. Có nhiều thay đổi chưa commit; không coi working tree là sạch hoặc tự ý stage toàn bộ.

## Product

**Viewer UI v1 production rollout 2026-10-11 — DEPLOYED / PASS:** approved ZIP e2ef0ec5faa04c23f2d273fe0812c0a093e2577545ed707070d07170a7c4516c; fresh24 preflight no drift. Deployment63d4cfc9-4e83-4a5a-8198-54d481b9e9d5, version05729448-a946-435b-be6f-a8e9ef915604,18:22:51 UTC+07. Exactly4 UI assets uploaded,21 reused;25 live HTTP/hash PASS. Real public heavy/5towers live-host Guide/Pen/offset/Undo/Clear +24 camera states PASS; both public project shares desktop/simulated mobile PASS,penDebug=1 PASS. No local model interception in final smoke;physical devices untested. Camera/clipping/zoom/appearance/GLBs/API/auth unchanged;R2/D1 no writes (read-only READY query). Rollback not required;previous version retained. No stage/commit/push. docs/VIEWER_UI_V1_PRODUCTION_ROLLOUT.md. Supersedes release HOLD below.


**Viewer UI v1 release bundle 2026-10-11 — FINAL PASS / DEPLOY HOLD:** fresh24 production HTTP/hash baseline matches deployed zoom/clipping; payload exactly styles.css, sketch.css, sketch-controller.js, viewer-shell.js, approved implementation bytes unchanged;21 assets preserved. dist/viewer-ui-v1-release/viewer-ui-v1-payload.zip SHA256 e2ef0ec5faa04c23f2d273fe0812c0a093e2577545ed707070d07170a7c4516c. ZIP-extracted regression heavy/5towers Guide+24 camera states PASS;5 simulated layouts/Pen/debug/input/18 unit checks PASS. Rollback ZIP exact3 old files plus remove new helper, no zoom/clipping revert. Reports/tests outside ZIP. No deploy/stage/commit/push. Await exact bundle approval; docs/VIEWER_UI_V1_RELEASE_BUNDLE.md.


**Plane / Guide integration 2026-10-11 — LOCAL REVIEW PENDING:** Plane enables a compact contextual Model/Guide/New Guide/picker/offset/Undo/Clear UI using the existing store and handlers; mouse/touch creation added, stroke drawing stays stylus-only, Section inactive. Heavy existing raw-dimensions Guide scale defect measured (1,200,590m vs metadata18.4156m); overlay now consumes the existing canonical bounds adapter, camera/clipping files unchanged. Guide workflow heavy/5towers PASS after correction;24 camera states PASS with Guides retained,5 simulated layouts/debug/input/Pen gating PASS,18 unit tests PASS;physical devices untested. Combined Viewer UI v1 proposal remains styles.css, sketch.css, sketch-controller.js, viewer-shell.js; old UI hashes superseded; no final bundle until review. No deploy/stage/commit/push. See docs/PLANE_GUIDE_INTEGRATION.md for final regression evidence and limitations.


**Viewer shell cleanup2026-10-07 — LOCAL ONLY:** sketch-controller.js/sketch.css only UI payload changes; penDebug=1 gates original panel; normal0 debugDOM.54px Pen/Plane/Section rail, existing stylus Pen toggle, Plane/Section disabled. Original materials/neutral environment+tone mapping remain default; no lighting/camera/model changes. Exact deployed zoom/clipping baseline preview8407; heavy/5towers24 camera states PASS, normal/debug UI PASS. Physical stylus untested; heavy model-viewer primitive association log observed, HIT/Face PASS. No deploy/stage/commit/push. Support scripts shell-cleanup-server/validate-shell-cleanup, docs/VIEWER_SHELL_CLEANUP.md. Next local layout review before UI bundle prep.

**Zoom production rollout2026-10-05 — DEPLOYED:** approved rebased ZIP a7a01323da2b74bba61f70996a24eeda1bc38df9676966e646d04542fad9c465; production version2c16cfb3-0a4e-4c7e-9097-ac80b390ee9a. Exactly3 zoom assets uploaded,21 unchanged; live24 HTTP/hash PASS. Clipping bridge/helper and app camera hunks preserved; old zoom bundle not deployed. Fresh production-asset mirror heavy/5towers/school36 camera states PASS, plus legacyZoom=1 native rollback12 states PASS; one final settle frame, final6s zero activity. Heavy direct live-host wheel/Face/modes/Reset PASS; 5towers/school are mirror tests, no verified live-host model URLs this turn. No stage/commit/push. See docs/ZOOM_PRODUCTION_ROLLOUT.md. Supersedes earlier DEPLOY HOLD below.

**School blocker closeout2026-10-05 — FULL PASS / DEPLOY HOLD:** exact candidate ZIP unchanged a7a01323da2b74bba61f70996a24eeda1bc38df9676966e646d04542fad9c465. School confirmed HIT640,360; Face alignment1,target equals hit,depth valid,FOV1; returnPerspective35/ISO1 PASS. Idle final camera73.3ms,frame hook264.6ms,count1 observed2206.2ms;2206.2–32231ms zero newactivity. One final settle frame, notloop. Local targeted harness only; no production zoom/clipping/model edits,no deploy/stage/commit/push. Prior final-review blocker resolved; docs/SCHOOL_FACE_IDLE_CLOSEOUT.md. Sole next action user approves new zoom ZIP rollout.

**Final zoom review2026-10-04 — NOT FULL PASS / DEPLOY HOLD:** rebased ZIP unchanged SHA256 a7a01323da2b74bba61f70996a24eeda1bc38df9676966e646d04542fad9c465; exactly3 files; clipping adapter/helper live bytes identical, inverse2 zoom app hunks restores clipping production app exactly. Fresh live baseline+ZIP extracted tests15/syntax/diff/hash PASS. Heavy/5towers/small17 phases each PASS; school1280x720 anchor/clip/FOV PASS but Face entry UNVERIFIED, idle1 late render vs expected0. Earlier school viewport463 invalidated; reload crash, fresh tab completed. No full rollout certification/deploy/stage/commit/push. Next: targeted school Face HIT + fully settled idle audit. See docs/ZOOM_FINAL_RELEASE_REVIEW.md.

**Clipping rollout 2026-10-04 — DEPLOYED:** production version05f0ca0e-f8e4-4064-9504-38cdf27015f0, đúng approved ZIP; chỉ3 camera assets upload,19 assets unchanged; live22 HTTP/hash PASS. Heavy/5towers live-host checks PASS; fresh production-asset mirror50/50 camera states PASS gồm small/school/control. Zoom cũ untouched/not deployed. New zoom candidate dist/desktop-zoom-clipping-release rebased on live clipping, review only; ZIP SHA256 a7a01323da2b74bba61f70996a24eeda1bc38df9676966e646d04542fad9c465;15 unit checks/syntax/hash/diff PASS,5towers17 anchor phases PASS,heavy Perspective/ISO UI smoke PASS; full zoom matrix other fixtures not rerun; no stage/commit/push. Xem docs/CLIPPING_ROLLOUT_ZOOM_REBASE.md.

**Separate camera clipping release 2026-10-04 — PREP ARCHIVE (superseded by deployed status above):** dist/camera-clipping-release/payload contains exactly app.js, instancing-camera.js, camera-framing.js; ZIP viewer-camera-clipping-payload.zip SHA256 a9ab32f5a11e92814d5be5bbd01b4540293336432e0544bee5a610c1f66054ce. Fresh live baseline; app only5 proven camera hunks (ISO metadata limits, effective FOV/transition guard/Face, canonical-bounds listener); no zoom/debug imports or native wheel marker change. Adapter/helper byte-identical proven local fix, model-viewer4.0.0 bridge unchanged. Heavy baseline reproduced near1200.192m vs reset radius35.576m; candidate reset radius30.6206m, render near20.492/far40.749m; ISO close8.287/28.544m. New50 states PASS: heavy instanced, existing uninstanced control,5towers artifact,small,school source; hit depths inside actual render projection, target/Reset metadata stable,FOV35/1,scale1,no contextLost; control matches target/radius/FOV/clip. Harness records projection after onBeforeRender because idle library planes may differ.3 payload math tests, syntax/diff/hash review PASS;GLBs/metadata unchanged. Entire prior zoom release directory hashes unchanged. No stage/deploy/commit/push. Docs CAMERA_CLIPPING_RELEASE_BUNDLE.md, evidence .wrangler/clipping-release/evidence. Sole rollout order after approval: clipping release → production regression verify → zoom release; future zoom app.js must be rebased on clipping baseline in a NEW reviewed bundle to avoid reverting5 camera hunks; do not deploy old zoom ZIP unchanged. Await user approval.

**Viewer-only OLD zoom bundle 2026-10-04 — SUPERSEDED / DO NOT DEPLOY:** dist/desktop-zoom-release/payload contains exactly app.js, zoom-wheel.js, zoom-interaction.js. app.js derived from fresh production baseline with only window-capture navigation marker and conditional import (legacyZoom=1 rollback); no local canonical framing/clipping/auth/cloud/pipeline changes included. 14 bundle unit checks, hash/syntax/diff review PASS; live11 viewer/share baseline hashes rechecked; GLBs unchanged; no stage/commit/push/deploy. small/5towers production-baseline matrix PASS (17 phases each, drift<0.001px,FOV35/1,Face/reset/modes,settled idle0). Visible5towers35 wheels/1 raycast309.5ms, frame avg140.70/p95183.60ms: first-hit/render lag remains. Heavy has pre-existing production clipping failure: near1200.19m vs radius35.58m, confirmed identical camera with native rollback; overall regression NOT FULL PASS. Heavy MISS→HIT reverse acquires new anchor, reverse-hit drift not measured; throttled heavy frames not used for perf. Do not deploy three-file directory as standalone site; preserve existing production asset manifest. Docs/manifest/evidence excluded from deploy. See docs/VIEWER_ZOOM_RELEASE_BUNDLE.md. Recommended sole next action: separate production bounds/clipping release review before zoom rollout; wait for user direction, do not silently mix fixes.

**Desktop zoom default promotion 2026-10-04 — LOCAL ONLY:** user sprint reports physical mouse “tạm ổn”; desktop wheel now imports anchored dolly without zoomPrototype flag on all hosts. legacyZoom=1 restores native, zoomPrototype=1 remains compatible alias.300ms end-of-handler cache/6px invalidation preserved. Normal wheel fixed FOV for Perspective/ISO and Face View (near-orthographic dolly); existing FOV UI/mode enter/exit unchanged. ctrl+wheel pinch and touch/pen native, no touch redesign. Normal path emits no zoom debug telemetry/projectAnchor; diagnostic zoomDebug only, zoomPerf localhost only. Window capture preserves user-navigation marker before stopping native wheel. Local small/5towers/heavy in/out, edge/background, another tower, reset/mode/Face and settled idle PASS; drift<0.001px, FOV35/1 stable, reference points inside clipping, framing/clipping code unchanged. Lightweight visible5towers:36 wheel/1 raycast, zoom136.26ms avg/p95167.10, orbit123.07ms; first hit289.40ms still expensive. Background-throttled trial discarded. School tried again at88%, follow-up state read timed out; tab closed, UNVERIFIED (not blocker). Rollback native35→33.359683 FOV confirmed.15 tests PASS, artifact hashes unchanged. No deploy/commit/push; production still previous navigation. No build/auth/cloud or pipeline changes. See docs/DESKTOP_ZOOM_DEFAULT.md, reports/zoom-desktop-promotion/summary.json; exact sprint files in doc. Sole next action prepare a viewer-only deployment bundle for review, preserving unrelated dirty changes; wait for explicit deploy approval. Supersedes older opt-in checkpoints below.

**Zoom burst-cache fix 2026-10-04:** local opt-in prototype only. Timestamp moved after telemetry;300ms inactivity and6px pointer threshold retained. Cache invalidated by pointer/key/load/reset/mode and external target/orbit/FOV/src attributes, not own damping. Debug reuses cached hit for immediate/delayed snapshots, no extra prototype hover raycast. Same synthetic5towers protocol,3 runs,1280×720 DPR1 (old audit DPR1.5): DEFAULT zoom83.88ms, prototype145.97ms, debug132.39ms; wheel/hit ratios173/0,101/3,112/4. Repeated raycasts eliminated; prototype still above fresh DEFAULT, first hit~250ms remains; no claim parity. Perspective facade/detail/tower drift0px, background target unchanged; ISO facade/detail~3e-12px/FOV1 stable, ISO tower pixel MISS. Settled idle0 renders/events/hits/debug. Heavy interior single-wheel smoke HIT/drift0/FOV35 stable.10 tests PASS, GLB hashes unchanged. No default zoom, touch, optimizer/instancing/clipping/auth/cloud changes; no deploy/commit/push. See docs/ZOOM_BURST_CACHE_FIX.md and reports/zoom-burst-cache; prior raw archived reports/zoom-performance-before-cache. Sole next action physical mouse5towers opt-in burst/anchor review. Supersedes prior audit recommendation below.

**Zoom performance audit 2026-10-04:** measurement-only completed on unchanged 5towers artifact, same initial Perspective camera, three repetitions per mode. Zoom RAF interval avg DEFAULT123.82ms / prototype363.43ms / prototype+debug652.40ms; existing renderer ~120ms. Prototype raycast ~257ms repeats each wheel because handler+render exceeds300ms burst expiry measured from handler start. Debug adds another ~302ms raycast; JSON0.045ms/DOM0.173ms are minor synchronous costs. Once-per-logical-burst measurement reduced stationary avg359.42→136.75ms (13/13→1/36 hit calls);30Hz did not reduce calls. Settled idle has0 renders/camera/raycast/debug; existing model-viewer RAF remains, no new permanent zoom loop. Single wheel DEFAULT9 camera events/10 renders/0 zoom raycasts, prototype4/5/1, debug2/3/3; no recursive camera-event cascade. Local zoomPerf instrumentation only; no normal zoom fix, GLB/optimizer/instancing/clipping/auth/cloud changes, deploy/commit/push. Report docs/ZOOM_PERFORMANCE_AUDIT.md; raw reports/zoom-performance. Sole recommended next action: move opt-in prototype burst timestamp to handler end after telemetry, then rerun A/B; fix NOT applied. This recommendation supersedes the previous prototype next-action checkpoint below.

**Hit-anchored zoom prototype 2026-10-03:** local opt-in `zoomPrototype=1` (localhost/127.0.0.1), default unchanged. Fixed-FOV anchored wheel + queued-goal safety guards, native touch/pan/Face View preserved, event-only drift overlay. Small facade/round-trip and 5towers A/B Perspective/ISO measured: native facade drift 7.92–18.36px, prototype <0.001px; ISO native 20.41px vs prototype <0.001px, FOV1 stable. Near-edge comparison also measured but camera states differ. 6 math/guard tests + syntax PASS. School browser became unresponsive in auto and mobile attempts; no school PASS, heavy interior and real S9 pending. No GLB/clipping/instancing/auth/cloud changes this sprint; no deploy/commit/push. See docs/HIT_ANCHORED_ZOOM_PROTOTYPE.md. Sole next action complete physical-mouse school A/B local; do not make prototype default.

**Zoom interaction audit 2026-10-03:** local-only zoomDebug overlay added; wheel runtime confirmed fixed target + coupled radius/FOV, no cursor hit used. Perspective identical wheel response for facade/top-region/background/edge/other group. ISO FOV 1→.939507°, radius 1106.312→1008.375m, reverse wheel only to 1037.879m. Sensitivity ISO misclassified overview by raw radius/diagonal. Touch source audit done, real S9 pinch pending. No behavior prototype, clipping/model/instancing unchanged; no deploy/commit/push. See docs/ARCHITECTURAL_ZOOM_AUDIT.md; sole next action opt-in local fixed-FOV hit-anchored dolly prototype.

**Public legal pages 2026-10-03:** privacy.html/terms.html/legal.css deployed with user-authorized contact kts.nguyentri@gmail.com; public shell/footer links, Tri Labs name and product description added; build copy list updated. Frontend version 6af348f6-8336-485a-a500-d35ce1c6ec04. Signed-out homepage 200; legal .html URLs canonicalize via existing 307 to /privacy and /terms then 200, no login. Live content/email/footer checked. Local mobile/tablet/desktop, build and dry-run PASS. Auth/backend/viewer unchanged; no commit/push/staging or new sprint. See docs/PUBLIC_LEGAL_PAGES.md.

**Auth UX 2026-10-03:** audit confirmed Production email code enabled but password still required/preferred and Google enabled with observed missing-client_id. Deployed frontend-only Clerk prebuilt sign-in-or-up configuration + Tri Labs text/colors, version 9f96cbb4-0c33-4f33-a844-8540ef7be881; only cloud-auth.js uploaded, other 17 served assets unchanged. No API/D1/viewer changes. 12 regression tests PASS. Clerk password toggles, existing verified-email safety check and Google custom credentials require Dashboard/Console user actions; password remains enabled at last audit. See docs/AUTH_UX_PASSWORDLESS.md for exact steps/tests. Sprint OPEN; no commit/push.

**Production auth rollout 2026-10-03:** supersedes older blocked checkpoints below. Clerk Production pk_live + issuer clerk.tri-labs.com + matching public PEM configured. Migration 0004 applied after backup: all 5 projects/7 jobs and token hashes/READY pointers preserved, legacy owners NULL. API version 8c52bc4e-015d-4924-8aa6-d2c50bf9e674; frontend version 070af53b-8875-495a-bbef-4698895b675b. Health 200/private signed-out 401; three old READY public model/metadata endpoints PASS; 12 viewer/share assets preserved byte-for-byte. R2 private verified, security scan zero findings, 12 tests PASS. Production Clerk sign-in modal rendered; successful real login/upload/READY/same-account second-device/second-account/legacy designated claim still pending manual E2E. Sprint OPEN; no commit/push/staging. See top update in docs/AUTH_PRODUCTION_CLOSEOUT.md for steps and evidence. Camera changes remain local and not deployed.

**Auth closeout checkpoint 2026-10-03:** người dùng xác nhận local login và same-account cross-browser đã chạy được. Pre-deploy syntax/12 tests/build/API+frontend dry-run/secret scan PASS; live API health 200. Chưa rollout: Clerk vẫn Development, cần Production pk_live/issuer/public PEM + DNS; Cloudflare remote D1 read bị từ chối 7403 nên chưa snapshot/migrate production. Review bundle dist/cloud-pages đã giữ 12 viewer/share assets byte-identical production, không đưa app.js/instancing-camera.js local hoặc camera-framing.js vào auth rollout. Bundle còn pk_test, NOT DEPLOYABLE. Không remote migrate/secrets/deploy/commit/push. Xem `docs/AUTH_PRODUCTION_CLOSEOUT.md` cho blockers, setup, file/staging set và manual E2E. Sprint chưa CLOSED; việc chuẩn bị Production Clerk là bước auth tiếp theo, camera S9 vẫn là work riêng pending.

**Cập nhật auth local 2026-10-03:** người dùng đã cung cấp Clerk development publishable key và PEM public key; issuer suy ra từ key và PEM đã đối chiếu khớp JWKS. Đã cấu hình ignored `.env`, đổi public config local sang localhost:8787, apply migration 0004 vào D1 local và bật API/preview. Health 200, private listing signed-out 401, Clerk JS/UI tải 200. Đang chờ người dùng đăng nhập tại `http://localhost:8000/cloud.html`; chưa xác nhận login/cross-device thật. Không remote migrate/deploy/commit/push. Thông tin này cập nhật phần “chưa có Clerk application” trong ghi chú sprint ngày 2026-10-02 bên dưới.

**Product Shell sprint — local 2026-10-02:** đã thêm Clerk adapter và server-side session verification, D1 `users`/`projects.owner_user_id` (migration 0004), account project listing và safe legacy-token claim. 12 API/auth tests PASS; browser fixture smoke desktop/tablet/mobile PASS; build và Wrangler dry-run PASS. Chưa có Clerk application, chưa remote migrate/deploy, chưa đăng nhập/E2E thật hoặc test Galaxy Tab S9. Production vẫn theo trạng thái browser-local mô tả bên dưới cho tới rollout. Xem `docs/PRODUCT_SHELL_AUTH.md` cho setup, migration và test matrix. Việc review camera trên S9 vẫn còn pending; không coi auth fixture smoke là camera/device validation.

Công cụ trình bày/review kiến trúc, không phải nền tảng BIM đầy đủ.
SketchUp/GLB → preprocessing local có tính xác định → artifact tối ưu, được validate → dashboard → viewer → public share link.
Cloud MVP dùng API/R2/D1 và worker Windows local để xử lý; viewer hỗ trợ camera kiến trúc và sketch S Pen.
Publisher runtime không cần AI/LLM/inference; AI chỉ là công cụ hỗ trợ phát triển, không tham gia xử lý model.

## Architecture

- **Publisher/optimizer:** Node.js ESM, glTF Transform, Sharp; `scripts/publish-model.mjs` → `publisher-core.mjs`. Output thành công là `dist/current/model.glb` và `metadata.json`.
- **Validation:** analyzer trong `glb-utils.mjs`, kiểm tra bảo toàn trong `validate-model.mjs`; `published-artifact-validation.mjs` kiểm tra metadata artifact cho preview/deploy.
- **Viewer:** website HTML/CSS/JS, Google `<model-viewer>` 4.0.0 render GLB. Camera adapter riêng; Three.js/WebGL overlay riêng cho stroke/guide. Không React/build framework cho viewer.
- **Cloud API:** Cloudflare Worker `cloudflare/worker.mjs`, cấu hình `wrangler.jsonc`.
- **R2:** bucket private `architectural-models`, chứa source, artifact và thumbnail; truy cập qua cơ chế API, không public bucket.
- **D1:** database `architectural-model-jobs`, ID `ff06c970-bfb3-4f4f-98b4-c13e63e9abec`; migrations trong `cloudflare/migrations/`.
- **Processing worker:** `scripts/cloud-worker.mjs` chạy trên Windows, claim job, gọi publisher-core, upload output rồi cập nhật READY/FAILED. Cloudflare Worker không trực tiếp chạy preprocessing nặng.
- **Dashboard/share:** `cloud.html`, `cloud-app.js`, `cloud.css`, public config `cloud-config.js`; production frontend đóng gói bằng `build-cloud-frontend.mjs`.
- **Experimental:** KTX2/Basis và large-model prototype có scripts/server riêng; không thay thế production WebP viewer.

## Product

**Viewer shell cleanup2026-10-07 — LOCAL ONLY:** sketch-controller.js/sketch.css only UI payload changes; penDebug=1 gates original panel; normal0 debugDOM.54px Pen/Plane/Section rail, existing stylus Pen toggle, Plane/Section disabled. Original materials/neutral environment+tone mapping remain default; no lighting/camera/model changes. Exact deployed zoom/clipping baseline preview8407; heavy/5towers24 camera states PASS, normal/debug UI PASS. Physical stylus untested; heavy model-viewer primitive association log observed, HIT/Face PASS. No deploy/stage/commit/push. Support scripts shell-cleanup-server/validate-shell-cleanup, docs/VIEWER_SHELL_CLEANUP.md. Next local layout review before UI bundle prep.

**Zoom production rollout2026-10-05 — DEPLOYED:** approved rebased ZIP a7a01323da2b74bba61f70996a24eeda1bc38df9676966e646d04542fad9c465; production version2c16cfb3-0a4e-4c7e-9097-ac80b390ee9a. Exactly3 zoom assets uploaded,21 unchanged; live24 HTTP/hash PASS. Clipping bridge/helper and app camera hunks preserved; old zoom bundle not deployed. Fresh production-asset mirror heavy/5towers/school36 camera states PASS, plus legacyZoom=1 native rollback12 states PASS; one final settle frame, final6s zero activity. Heavy direct live-host wheel/Face/modes/Reset PASS; 5towers/school are mirror tests, no verified live-host model URLs this turn. No stage/commit/push. See docs/ZOOM_PRODUCTION_ROLLOUT.md. Supersedes earlier DEPLOY HOLD below.ion Workflows

**Local:** `npm run publish -- "D:\Models\tower.glb"` → `dist/current` → `npm run preview`. Preview chỉ serve artifact đã validate; không chọn source khác hoặc optimize. Viewer URL: `http://localhost:8000/?model=./dist/current/model.glb`.

**TEST_MODEL.bat:** drag-drop source GLB → publish đúng một lần → validate → production viewer preview, tự mở browser. Console chạy foreground, Ctrl+C dừng server; lỗi được log và pause.

**DEPLOY_MODEL.bat:** drag-drop source GLB → publish đúng một lần → validate/receipt → Git/GitHub deploy adapter. Có `--dry-run`. Không thêm second publish/optimization pass. Ngược lại, **`npm run deploy` dùng artifact đã published**, không phải lệnh nhận source mới. GitHub adapter giữ riêng khỏi publisher-core và giới hạn model dưới 100 MiB.

**UPLOAD_TEST_MODEL_R2.bat:** drag-drop GLB → publish/validate → upload artifact test lên R2 → in viewer URL. Không Git deployment; phù hợp model lớn vượt giới hạn GitHub. Có thể dùng `npm run upload-test-model:r2 -- "D:\Models\model.glb"`.

**Cloud project:** upload → R2 source → D1 job QUEUED → local worker claim/PROCESSING → publisher-core → upload artifact → READY → dashboard/viewer/share. Worker tắt thì job chờ; bật lại xử lý. Job mới FAILED không được thay artifact READY trước đó.

GitHub Pages legacy: `https://ktsnminhtri-wq.github.io/3d-viewer-template/?model=./dist/current/model.glb`. GitHub dành cho code/config/docs, không phải nơi chứa model test lớn. R2 là hướng test lớn hiện tại.

## Publisher

- Pipeline có tính xác định, không AI; source path truyền vào publish là immutable, không sửa/rename/xóa/overwrite.
- Giữ geometry và rendered triangles; không simplification/LOD mặc định. Storage/accessor layout có thể thay đổi khi cleanup/reuse.
- Cleanup material theo thuộc tính chức năng đầy đủ, primitive consolidation, unused resources và repeated geometry; runtime instancing `EXT_mesh_gpu_instancing` dùng ở nhánh LARGE/HIGHLY_FRAGMENTED phù hợp, không disable globally.
- Complexity classes: SMALL, MEDIUM, TEXTURE_HEAVY, LARGE, HIGHLY_FRAGMENTED; lựa chọn nhánh theo analyzer, không chỉ file size. TEXTURE_HEAVY đi normal-safe texture path, không bị nhầm thành geometry-heavy.
- Profile `viewer-safe`: max texture 2048 px, color WebP quality **82**, `webpEffort: 67` (glTF Transform mapping tương ứng libwebp effort **4**), texture concurrency **1**.
- Giữ transparency. Non-color maps dùng lossless; giữ JPEG/PNG hợp lệ nếu chuyển WebP tiết kiệm dưới 2%. Không giả định mọi texture đều phải WebP hoặc lossy.
- Benchmark chính: small/root model khoảng 9.71 MiB; 5towers artifact instanced có sẵn khoảng 19.23 MB; school source khoảng 110.91 MiB, rất nhiều mesh; heavy interior là texture-heavy. Không nhầm số đo source với output hoặc raw storage với rendered complexity.

## Validation

Hard checks: scene-referenced POSITION/NORMAL/UV counts, rendered triangles, primitive modes, rendered triangle distribution theo core material, material/core signatures và texture-slot layout, world bounds trong tolerance, texture decode/size, required extension policy và Khronos validation.

Invariant quá chặt trên **raw stored POSITION/NORMAL counts đã được sửa**: storage count có thể đổi nếu referenced count vẫn giữ nguyên. Đây là warning, không mặc định thất bại. Validation không chỉ kiểm tra tổng triangle count.

Warnings có thể chấp nhận: storage-count change với referenced invariant giữ nguyên; very large/small bounds, center xa origin; source cần texture resize; transparency không match được bằng unique stable name. Phải đọc warning cụ thể, không blanket-ignore. Invalid texture/bounds hoặc vi phạm bảo toàn output phải fail.

Metadata validation có schema compatibility riêng; camera canonical bounds hiện chấp nhận schema 2/3, `validation.passed=true`, center/size/min/max hữu hạn và nhất quán, diagonal > 0. Không sửa schema/giảm validation để che lỗi.

## Texture-heavy Models

Heavy interior: source ~243.84 MiB → production WebP ~158.57 MiB, **812 unique textures**. Texture processing ~38–43 giây; total publish ~123–132 giây tùy run/máy.
Estimated decoded texture memory ~459 MiB, có mipmaps ~612 MiB. Mobile risk HIGH/HIGH_RISK cho Tab S9-class; recommended profile **desktop-only**.
WebP giảm download/storage nhưng không giảm đáng kể decoded/GPU memory. Đây là số benchmark/ước tính, không phải cam kết thời gian hay GPU allocation đo trên mọi thiết bị.

## KTX2 Prototype

**EXPERIMENTAL, NOT PRODUCTION.** WebP baseline ~158.57 MiB GLB/~612 MiB estimated texture memory với mipmaps. KTX2 UASTC prototype ~245.50 MiB GLB/~202 MiB estimated GPU memory khi transcode ASTC, giảm ~67%.
Tradeoff: file lớn hơn, preprocessing chậm hơn, first usable frame chậm thêm khoảng 3 giây trong benchmark; chưa kết luận thực tế trên Tab S9. Production vẫn WebP. Adaptive/selective KTX2 có thể nghiên cứu sau, không bật mặc định.

## Viewer / Camera

UI camera hiện tại: **Perspective, ISO, Face View, Reset**; không quay lại UI 2P/3P cũ. ISO là pseudo-orthographic bằng FOV nhỏ (1°), góc isometric canonical, vẫn orbit; Face View căn theo mặt/hit. Perspective default FOV khai báo 35°; FOV thực phụ thuộc aspect. Phải phân biệt hai giá trị để tránh compounding khi chuyển mode trên viewport dọc.

Bug đã chứng minh: model-viewer 4.0.0 tính bounds sai với EXT_mesh_gpu_instancing. Heavy true bounds ~15.35 × 3.35 × 9.60 m, diagonal **18.415589 m**; raw viewer size sai ~957238 × 82559 × 719926 m. Near/far bị kéo theo bounds sai gây ISO close zoom biến mất; framing/transition làm Perspective khó tìm model.

**Fix mới đã implement/test LOCAL, chưa deploy/commit/push:**

- `camera-framing.js` kiểm tra canonical metadata bounds, tính fit/limits/clipping; fallback model-viewer chỉ khi metadata thiếu/invalid, có warning.
- `instancing-camera.js` dùng canonical metadata cho mọi model, sửa camera/framing qua bridge hẹp; giữ raw bounds cho debug.
- Gọi D=canonical diagonal, d=actual camera distance tới canonical center: near=max(D×0.0001, 0.000001, d−0.55D); far=max(2×epsilon, d+0.55D). Không arbitrary clipping range.
- ISO min radius D; max=3×D/(2sin(FOV/2)), tại 1° ~171.89D. Bỏ radius×100. Heavy min ~18.42 m; reset Perspective radius ~30.62 m.
- ISO ↔ Perspective giữ target/direction. Khi về Perspective radius có protective floor 0.55D + khoảng cách target-center để không đưa mắt vào model; có thể zoom-out nhẹ có chủ đích. Manual Perspective zoom vẫn cho gần hơn.
- Reset/adaptive zoom dùng canonical center/diagonal. `?cameraDebug=1` (hoặc `&cameraDebug=1`) hiển thị raw/canonical bounds, target/orbit/FOV, near/far và hit-test.

Regression local **50 trạng thái PASS**: heavy instanced + uninstanced control, 5towers artifact đã có, school source, small. Gồm ISO close, Perspective close, chuyển mode, Reset và Face; có heavy portrait viewport. Hit còn geometry, không context loss. Không tuyên bố đã test S9. Raw 5towers nhiều node làm load nặng nên dùng existing artifact, không optimize lại cho test.

Bridge dựa trên internals model-viewer 4.0.0, chỉ hook scene.onBeforeRender và camera/framing; re-test khi upgrade. Thiếu valid metadata thì fallback không đảm bảo sửa bounds instancing. Không hỗ trợ thêm arbitrary model orientation/scale/AR camera trong fix này.

## Sketch

Model render bởi model-viewer; world-space stroke/guide render trong transparent Three.js/WebGL overlay camera-synchronized. S Pen lấy hit XYZ/normal; stroke có spatial reference surface/plane, guide/trace-plane structures và các tương tác hiện có cần giữ nguyên.
Surface stroke occlusion là approximate model hit-test, không shared depth buffer. Không permanent RAF; dùng cập nhật theo sự kiện/nhu cầu. Heavy models ẩn surface strokes khi orbit, recompute sau; guide vẫn có overlay semantics. Shared-depth occlusion thật cần renderer architecture change riêng, không migrate trong camera sprint.

## Cloud

Frontend: **https://app.tri-labs.com**. API: **https://architectural-model-cloud-mvp.kts-nguyentri.workers.dev**. Đây là deployment đã có theo project context; task handoff không re-deploy hoặc kiểm tra live lại.
Dashboard: list/create project, upload/replace, status, thumbnail, open viewer, copy share link, responsive UI.
Chưa real login; creator edit token lưu localStorage browser tạo project. Public share mở không login; ownership/cross-device account access chưa có.

Thumbnail: headless Chromium + model-viewer, WebP **640×400** (`generate-thumbnail.mjs`). Small hoạt động; large có thể timeout và placeholder. Thumbnail failure không fail project job; reliability large thumbnail chưa phải priority.
Secrets chỉ local env/Worker secrets; không in/commit. Không đưa R2 key/token vào public config hoặc tài liệu. Camera fix mới chưa mặc định có trên production chỉ vì local đã PASS.

## Known Limitations

- Chưa authentication/cross-device ownership; public-share control còn MVP.
- Heavy textures vẫn rủi ro mobile; KTX2 experimental.
- Camera bridge phụ thuộc internals 4.0.0 và metadata đúng artifact.
- Large thumbnail không đáng tin hoàn toàn; school/raw fragmented scenes có load/render cost cao.
- Sketch occlusion approximate vì separate WebGL contexts.
- Chưa section plane/clipping box hoặc advanced drawing-plane workflow đầy đủ; không đồng nghĩa chưa có guide prototype.
- Working tree nhiều modified/untracked từ sprint trước, gồm model artifact. Phải review/classify trước checkpoint; không git add -A hoặc coi mọi thay đổi là thuộc task mới.

## Current Roadmap

Ưu tiên **Product Shell** trước advanced architect tooling: account, project ownership, cross-device access, public share control đủ dùng. Không overbuild auth. Sau đó mới quay lại plane selection/drawing plane, section/clipping và advanced markup.

## Immediate Next Step

**Một hành động trước mắt: review camera fix trên Galaxy Tab S9.** Chạy `npm run preview:lan -- --no-open`; laptop/S9 cùng Wi-Fi, mở URL LAN được in ra (Windows Firewall có thể cần cho Node trên Private network). Test ISO close zoom, ISO→Perspective, Perspective→ISO, Reset cả hai mode, Face View; thêm `&cameraDebug=1` nếu cần.
Nếu S9 PASS: freeze camera, rồi sprint Product Shell MVP — Authentication + Cross-device Project Ownership. Không tự deploy hoặc khởi động sprint tiếp khi chưa yêu cầu.

## Project Rules

- Source GLB immutable; không sửa model/material/texture trong lighting-only task.
- Lighting mặc định preview-only; chỉ commit/deploy sau explicit **APPROVED**. Preview Lighting Studio local-only, Save Lighting ghi `lighting-config.json`; production áp dụng saved values, không customer exposure controls/localStorage.
- Preview chỉ serve validated dist/current; publish và deploy riêng.
- Không weaken validation blindly, disable instancing globally hoặc thêm simplification/LOD khi chưa được xét riêng.
- Runtime AI-free; R2 private; failed replacement không thay last READY.
- GitHub code/config/docs, không large binary assets; giữ .env/credentials/logs/temp ngoài Git.
- Không commit/push/deploy nếu chưa explicit request; một sprint mỗi lần, minimal refactor, bảo toàn viewer features.

## Important Files

Paths dưới đây relative tới `D:\3d-viewer-template`:

- Quy tắc/onboarding: `AGENTS.md`, `README.md`, `package.json`, tài liệu này.
- Publisher: `scripts/publish-model.mjs`, `publisher-core.mjs`, `publisher-profile.mjs`, `publisher-complexity.mjs`, `optimize-model.mjs`, `glb-utils.mjs` (các tên sau cũng trong scripts/).
- Validation: `scripts/validate-model.mjs`, `scripts/published-artifact-validation.mjs` và test tương ứng.
- Viewer: `index.html`, `styles.css`, `app.js`, `instancing-camera.js`, **`camera-framing.js`**, `camera-debug.js`, sketch modules, `lighting-config.json`.
- Preview/workflow: `scripts/preview-server.mjs`, `scripts/test-model.mjs`, `scripts/deploy-current-model.mjs`, `scripts/deploy-model.mjs`, `scripts/upload-test-model-r2.mjs`; ba BAT launchers.
- Cloud: `cloudflare/worker.mjs`, `wrangler.jsonc`, migrations, `scripts/cloud-worker.mjs`, dashboard files, `scripts/build-cloud-frontend.mjs`, `scripts/generate-thumbnail.mjs`.
- Camera evidence: `reports/camera-bounds-clipping-audit.md`, `reports/camera-framing-bugfix.md`, `scripts/camera-framing.test.mjs`; fixtures/PNG/JSON dưới ignored `experimental/camera-audit/`.
- Texture experiment: `scripts/texture-memory.mjs`, `scripts/ktx2-prototype.mjs` và ktx2 preview/benchmark scripts; không production defaults.

Trước task mới: đọc code hiện tại + git status, không suy từ toàn bộ chat cũ. Handoff này không chứa secret và không thay đổi app behavior.


