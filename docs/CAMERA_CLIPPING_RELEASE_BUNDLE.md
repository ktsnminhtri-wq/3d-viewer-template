# Camera bounds / clipping release — review

2026-10-04. LOCAL PREP ONLY. Không stage, deploy, commit/push. Zoom bundle hiện hữu giữ nguyên.

## Bug production

model-viewer4.0.0 tính raw bounds bằng base POSITION/matrixWorld nhưng bỏ instanceMatrix trong vertex reduction. Heavy có canonical diagonal18.415589m nhưng raw framing sphere600096m; library far≈1200192m khiến near floor far/1000≈1200.192m. Reset radius35.576m hoặc ISO zoom close nằm trước near plane. Raycast HIT không chứng minh geometry được rasterize. ISO max radius×100 còn làm far/near quá lớn với control không instancing.

Nguồn đã đọc: PROJECT_HANDOFF_CURRENT.md, reports/camera-framing-bugfix.md, reports/camera-bounds-clipping-audit.md và các fixed-* regression reports/control-comparison tại experimental/camera-audit. Dùng fix local đã chứng minh, không redesign camera.

## Exact production payload

| File | Functions / trách nhiệm |
| --- | --- |
| app.js | applyNearOrthographicBounds dùng diagonal metadata + orbitLimits; setViewMode giữ declared FOV, đổi radius theo effective FOV và bảo vệ eye khi ISO/Face→Perspective; setPerspectiveFov/enterFaceView dùng effective FOV cho aspect; viewer-canonical-bounds listener cập nhật modelDiagonal và defaultTarget. |
| instancing-camera.js | initializeCanonicalModelFraming thay adapter production chỉ áp cho instancing. internal truy cập scene; applyClipping cập nhật near/far trước frustum và framing sphere đúng metadata; getFraming/getBounds/getLimits/effectiveFov hỗ trợ app/reset. |
| camera-framing.js | canonicalBounds kiểm tra schema2/3, validation.passed, center/size/min/max nhất quán; orbitLimits theo D/FOV; clippingPlanes theo khoảng cách eye→canonical center. |

app.js có đúng5 diff hunks trên baseline live:4 functions + canonical-bounds event. Không lấy window capture wheel marker, zoom import, cameraDebug/zoomDebug/zoomPerf local. Hai module camera byte-identical local proven source. Reset handler production không cần sửa vì getFraming mới cung cấp metadata center/radius35°.

modelDiagonal cũng được dùng bởi adaptive native wheel sensitivity có sẵn; listener dùng diagonal thật cho biến camera chung và gọi updater cũ. Không thêm wheel handler/dolly/anchor-cache; native wheel/pinch vẫn là model-viewer. Đây là dependency dùng chung đã có trong proven fix, không lấy mã zoom prototype.

Không HTML/CSS, auth/cloud/KTX2/experimental/optimizer, debug/report/log/test/artifact trong payload. viewer.html live đã load instancing-camera.js; adapter tự import camera-framing.js nên không cần sửa HTML/build pipeline.

## Exact changed behavior

Canonical center/diagonal từ validated metadata cho cả instanced/uninstanced. Perspective reset fit ở FOV35° thay fit30° cũ; min0.01D/max3fit35°. ISO declaredFOV1°, min1D/max3fit1°; không radius×100. Near=max(0.0001D,1e-6,d−0.55D), far=max(2epsilon,d+0.55D). ISO/Face→Perspective radius ít nhất0.55D+targetOffset; target và hướng không nhảy, camera có thể lùi có chủ đích. Perspective/ISO declaredFOV35°/1° được giữ qua aspect conversion.

## model-viewer dependency

Pin model-viewer4.0.0 giữ nguyên HTML baseline. Bridge hẹp đọc symbol scene, camera, target.matrixWorld, boundingSphere, idealAspect và chain onBeforeRender trước frustum. Không setter near/far public, không AR/XR camera writes, không geometry/culling/instance/material changes, không RAF mới. Implementation giữ đúng local source, gồm contract guard. Phải revalidate toàn regression nếu nâng model-viewer. Metadata không hợp lệ/missing fallback native với warning: không bảo đảm sửa bounds của instancing không có metadata tương ứng.

## Regression

Server riêng localhost:8400 dùng live viewer baseline + clipping payload, không zoom code. Baseline heavy chạy trước candidate;10 states baseline saved. Candidate test matrix gồm initial/Reset/ISO/ISO-close/ISO→Perspective/Perspective-close/Perspective→ISO/Reset-from-ISO/Face/Face-reset. Harness chỉ đo theo yêu cầu, không deploy. Giá trị near/far tại onBeforeRender mới là projection rasterization: idle control values có thể được library ghi lại sau frame. Harness capture projection sau hook, không sửa implementation production.

3/3 camera math unit tests của payload PASS. Syntax cả3 file PASS. Hash/allowlist/import/diff review PASS, baseline live9 asset không drift. ZIP entries được đọc và hash khớp manifest, chỉ3 files.

| Fixture | Release candidate |
| --- | --- |
| Heavy instanced | 10/10 states PASS: hit depth nằm trong clip, canonical metadata active, target/reset stable, scale1, không contextLost. |
| Heavy uninstanced control | 10/10 PASS; target/radius/FOV/near/far khớp instanced trong tolerance1e-6. Control có sẵn chỉ được đọc, không tạo uninstance mới, không disable instancing production. |
| 5towers instanced artifact | 10/10 PASS, initial/reset/close/transition/Face, FOV35/1 đúng, target metadata không nhảy. Không dùng source5towers nguyên bản nặng. |
| Small | 10/10 PASS cùng matrix. Artifact root9.71MiB là kiến trúc5towers cùng bounds, file riêng; không coi đây là scene độc lập hoàn toàn. |
| School source116MB | 10/10 states PASS trên release candidate mới; source có sẵn được đọc nguyên trạng. Screenshot school-after.jpg xác nhận model render. |

Heavy BEFORE Reset: radius35.576187m, near1200.192155m/far1200192.154662m, hit depth−77.5044 (ngoài frustum). BEFORE ISO close D18.415589m: depth−135.9202. AFTER Reset: radius30.620609m, near20.492035/far40.749183m, depth−0.19089. AFTER ISO close: near8.287015/far28.544164m, depth0.48734. AFTER ISO→Perspective: radius10.128574m, near0.001842/far20.257148m. Model xuất hiện lại trong screenshot AFTER; geometry nguyên bản có phần mái mở, không thêm section/cut plane.

Evidence mới: .wrangler/clipping-release/evidence/summary.json, baseline-heavy.json, candidate-{heavy,control,small,5towers,school}.json và screenshots heavy-before/heavy-after/control-after/5towers-after/small-after/school-after.jpg. idle-camera-read-heavy.json là lượt đọc idle planes, loại khỏi phép đo projection tại render. Không file evidence nào nằm trong ZIP.

## Release artifact / rollout

Directory dist/camera-clipping-release/payload. ZIP viewer-camera-clipping-payload.zip chỉ ba production files. Manifest/docs/tests/evidence nằm ngoài ZIP. Đây là asset overlay, không standalone-site deploy; preserve toàn manifest/routes/asset production còn lại, không dùng generic dirty-tree cloud build.

Một thứ tự rollout duy nhất: clipping release → regression verify production → zoom release. Trước bước zoom phải tạo/review phiên bản zoom release mới trên clipping baseline, chỉ ghép zoom hunks; deploy nguyên ZIP zoom cũ sẽ revert app.js clipping hunks. Không chỉnh ZIP zoom cũ trong sprint này.

## Exact SHA256

ZIP: a9ab32f5a11e92814d5be5bbd01b4540293336432e0544bee5a610c1f66054ce

| File | Bytes | SHA256 |
| --- | ---: | --- |
| app.js | 22474 | 0caceefb1f7332c22af67a0d69f8fe5952e27b045551b77521a3820ec4814c45 |
| instancing-camera.js | 4008 | b3c38e203328419be346a77b52ef2dd598295b7fbc74617efc3057802af9dbae |
| camera-framing.js | 1091 | 710d8fb22c975e05df0d6fd388037a3983c5ee1842760d024716be5a4a34919f |

**Final status: clipping candidate READY FOR REVIEW.** 50/50 candidate states PASS trên5 fixtures;10 baseline heavy states tái hiện lỗi. Chưa stage/deploy/commit/push. SHA256 toàn bộ zoom release directory giữ nguyên, không sửa zoom docs/bundle. UI/backend/auth/cloud/optimizer inputs giữ nguyên. Chờ user duyệt bundle cuối.
