# Clipping rollout và zoom bundle mới — 2026-10-04

Clipping production version: `05f0ca0e-f8e4-4064-9504-38cdf27015f0` trên app.tri-labs.com. User approved clipping ZIP; không commit/push/stage. Wrangler chỉ upload app.js, instancing-camera.js, camera-framing.js, 19 asset đã tồn tại. Header/router/compatibility date khớp version trước; không deploy zoom cũ.

ZIP approved SHA256: `a9ab32f5a11e92814d5be5bbd01b4540293336432e0544bee5a610c1f66054ce`. 22 served asset HTTP 200 và SHA256 khớp payload/preserved baseline. Receipt tại `.wrangler/clipping-rollout/deployment.json`.

## Regression sau deploy

Heavy và 5towers: trực tiếp URL production, Perspective/ISO/close wheel/ISO→Perspective/Reset render bình thường. Screenshots `.wrangler/clipping-rollout/heavy-production.jpg`, `5towers-production.jpg`.

Ma trận định lượng dùng 22 asset tải mới từ production và kiểm tra SHA256, fixture local immutable; không deploy harness hoặc model. Heavy/control/5towers/small/school: 50/50 trạng thái PASS, hit depth trong actual onBeforeRender projection, metadata bounds active, Reset/target ổn định, FOV35/1, scale1, no contextLost. Heavy instanced và control uninstanced khớp camera đến 1e-6. Small/school không có URL production công khai được xác minh; kết quả của chúng là production-asset mirror, không phải live-host E2E. Evidence `.wrangler/clipping-rollout/evidence/summary.json`.

Bridge model-viewer4.0.0 giữ nguyên; cần revalidate khi nâng version.

## Zoom candidate — review only

Directory mới `dist/desktop-zoom-clipping-release/`, không sửa directory cũ. Payload chỉ app.js, zoom-wheel.js, zoom-interaction.js. App dựa trên clipping production SHA256 `0caceefb1f7332c22af67a0d69f8fe5952e27b045551b77521a3820ec4814c45`; chỉ hai hunks: window capture navigation marker và import zoom-wheel trừ legacyZoom=1. Giữ toàn bộ năm hunks clipping, không auth/cloud/debug changes.

Wheel byte-identical bundle đã review, cache300ms/6px, miss fallback, bounded dolly, FOV stable, native touch/ctrl-wheel. Context ưu tiên canonical getBounds từ clipping bridge; fallback framing35° thay30°. 15 unit checks + syntax/diff/hash review PASS. New 5towers browser anchor regression17 phases PASS: Perspective/ISO surface hit, background/edge fallback, drift<0.001px, FOV35/1 stable, transitions/Face/reset, settled idle0 render/camera events. Heavy new zoom UI wheel smoke in Perspective và ISO render bình thường. Không coi synthetic/background test là đánh giá lag bằng chuột thật. Full zoom17-phase matrix chưa rerun trên heavy/small/school; clipping50-state matrix là suite riêng. Chưa phê duyệt deploy zoom.

ZIP mới: `dist/desktop-zoom-clipping-release/viewer-zoom-clipping-baseline-payload.zip`.
SHA256: `a7a01323da2b74bba61f70996a24eeda1bc38df9676966e646d04542fad9c465`.
Individual file SHA256 nằm trong manifest.json; ZIP entries đúng ba payload files. Old zoom toàn directory hash unchanged. Review script `scripts/review-zoom-clipping-release.mjs` PASS.

ZIP là asset overlay, không deploy ba file như standalone site. Không chứa docs/test/report/log. Baseline camera-framing.js và instancing-camera.js tiếp tục dùng production hiện tại.

Rollout order: clipping đã deploy → regression verify → review bundle zoom mới → chỉ deploy zoom sau approval riêng.
