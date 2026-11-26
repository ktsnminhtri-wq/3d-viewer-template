# Final zoom bundle review — 2026-10-04

**2026-10-05 closeout: FULL PASS for defined release regression.** School confirmed-HIT Face/return/clipping/FOV PASS; only one final settle frame, then30.025s zero recurring activity. No payload changes. See SCHOOL_FACE_IDLE_CLOSEOUT.md. Earlier NOT FULL PASS below is preserved audit history; resolved by this targeted check, not relaxed assertions or a new ZIP. Deploy hold remains.

Review only; không deploy, stage, commit/push. ZIP và payload giữ nguyên từ bundle rebased đã chuẩn bị.

## Byte preservation

Fresh production fetch khớp toàn bộ preserved baseline manifest. `instancing-camera.js` và `camera-framing.js` khớp byte approved clipping payload đang deployed. ZIP không chứa hai file này; rollout sau approval phải giữ nguyên chúng trong production asset manifest.

app.js mới không thể byte-identical toàn file vì có zoom additions. Đảo đúng hai hunks zoom (window capture marker và conditional import) tạo lại app.js production byte-for-byte, SHA256 `0caceefb1f7332c22af67a0d69f8fe5952e27b045551b77521a3820ec4814c45`. Vì vậy cả năm camera clipping hunks giữ nguyên byte; không kéo auth/cloud/experimental working-tree code.

Model-viewer4.0.0 và narrow internal bridge giữ nguyên. Native touch/ctrl-wheel và legacyZoom=1 rollback được giữ. Không permanent RAF trong payload.

## ZIP contents / SHA256

ZIP: `dist/desktop-zoom-clipping-release/viewer-zoom-clipping-baseline-payload.zip`.

ZIP SHA256: `a7a01323da2b74bba61f70996a24eeda1bc38df9676966e646d04542fad9c465`.

| File | Bytes | SHA256 |
| --- | ---: | --- |
| app.js | 22730 | 2d27523f0fb7038887dd8de7f76ab21190eefe9306d17b3231f59f281931baa7 |
| zoom-wheel.js | 3874 | 520cc1a47607956ec09b2001a1f88856dd1ed51e1ae313d4ac299af7471fc3fc |
| zoom-interaction.js | 4655 | 442b1e37c0c6452c24d069957b08342fc4c51ecf60edb78fd2c934ba27548ca6 |

Extracted ZIP đúng ba entries ở root; từng extracted file hash khớp manifest. Không reports/logs/tests/docs/assets khác. Old zoom bundle toàn directory giữ nguyên hash và không được dùng rollout.

## Final regression method

Server8403 dùng fresh live clipping baseline + file giải nén từ ZIP, không dùng working-tree viewer. Immutable small,5towers,heavy fixtures không optimize/modify. Test harness chỉ local; render camera probe chain onBeforeRender sau clipping hook, capture projection/near/far lúc rasterization. Idle camera planes có thể bị model-viewer rewrite nên không dùng để phán clipping.

15 unit checks và syntax checks extracted ZIP PASS. Browser matrix 17 phases/fixture gồm facade/detail/tower/background/edge ở Perspective và ISO; wheel-in/out; mode transitions/Reset/Face/Face exit; settled idle. Đây là production-like synthetic regression, không phải test production host với zoom đã deploy và không thay thế đánh giá chuột thật/Tab S9.

Browser suite status: **NOT FULL PASS / SCHOOL FACE UNVERIFIED**. Heavy,5towers,small17 phases mỗi fixture PASS (51 phases đầy đủ). School chạy17 phases ở viewport1280×720: Perspective/ISO hit depth nằm trong render clipping range, drift<0.001px,FOV stable, mode/Reset PASS; idle có1 render muộn; nhưng face-wheel before/after vẫn perspective vì không vào Face ở tọa độ test. Không gọi bước đó là Face PASS. Hai thao tác UI trên surface nhìn thấy được cũng chưa xác nhận Face entry; chưa xác định lỗi product hay hit/input test. Không sửa camera/zoom bundle. School lượt đầu viewport co463×614 loại bỏ; reload crash, fresh tab tải lại thành công, rerun desktop ổn định.

School idle kiểm tra cuối không đạt0: có1 render muộn (~2009.6ms CPU,252164 draw calls), cameraEvents0, không raycast mới; không kết luận permanent RAF hoặc nguyên nhân zoom từ số liệu này. Vì vậy school idle chưa PASS.

Final evidence `.wrangler/zoom-final-review/evidence/summary.json`; screenshots `.wrangler/zoom-final-review/5towers-final.jpg`, `heavy-final.jpg`. Chưa chứng nhận full rollout regression; không deploy, không stage/commit/push. Một bước tiếp theo: xác minh school Face View bằng điểm raycast HIT đã biết và đo idle sau khi renderer thực sự settle trong harness; không thay đổi bundle trước khi có chẩn đoán.
