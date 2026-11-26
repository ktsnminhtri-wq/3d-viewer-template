# Viewer-only zoom release bundle — review

Ngày: 2026-10-04. Chưa deploy, stage, commit hoặc push.

## Phạm vi

Payload: dist/desktop-zoom-release/payload. Chỉ ba asset production:

| File | Vai trò |
| --- | --- |
| app.js | Giữ nguyên baseline live, chuyển wheel navigation marker sang capture và import zoom-wheel.js trừ legacyZoom=1. |
| zoom-wheel.js | Desktop hit-anchored dolly, cache 300ms tính từ cuối handler, ngưỡng pointer 6px, invalidation theo tương tác/reset/mode/source; không telemetry/debug. |
| zoom-interaction.js | Math dolly và bridge chỉ đọc model diagonal/native camera limits cho model-viewer 4.0.0. |

Manifest chứa bytes/SHA256 và baseline hashes. Tài liệu, manifest, test, server, báo cáo không phải asset deploy. Không đưa app.js local hay instancing-camera.js local vào payload: chúng có các thay đổi framing/clipping chưa deploy. Không có auth/cloud, experimental, GLB, optimizer, report/log, test artifact, HTML/CSS trong payload.

## Ảnh hưởng dự kiến

Wheel desktop mặc định dolly về hit dưới cursor, giữ FOV hiện tại. Khi MISS dùng target hiện tại. Giới hạn radius production được giữ nguyên, cùng các guard khoảng cách/diagonal và target shift. ISO và Face dùng scale tương đối. Reset, mode/FOV UI, native orbit/pan giữ logic production. Ctrl+wheel, touch/pinch và pen không nhận handler mới. legacyZoom=1 phục hồi native wheel. Không thêm RAF thường trực.

Raycast đầu burst vẫn có chi phí; cache giảm lặp lại, không bảo đảm mọi model hết lag. Pinch thật trên Tab S9 chưa được xác nhận. Không bao gồm canonical bounds/clipping fix local.

## Deploy sau duyệt

Đây là asset overlay, không phải toàn bộ website. Không chạy deploy frontend hiện tại vì nó build từ dirty tree. Không deploy thư mục ba file như site độc lập vì sẽ loại các asset/routes còn lại. Khi được duyệt phải giữ asset manifest production và thay đúng ba asset; không upload phiên bản auth/cloud local. Kiểm tra baseline không drift trước khi thực hiện, lưu rollback app.js baseline và receipt asset manifest.

## Kiểm tra

Diff review: app.js đúng hai thay đổi; math giữ nguyên bản đã kiểm tra; wheel không __zoomPerf/debug/projectAnchor/RAF. Hash và syntax cả ba file PASS. Fresh signed-out HTTP 200 và hash baseline 11 viewer/share asset đã đối chiếu, không drift tại thời điểm review. 14 unit checks cho bundle PASS; GLB hashes khớp checkpoint trước.

Server regression riêng ở localhost:8300 dùng viewer production + payload, không dùng camera adapter local. Metadata small/5towers bổ sung extensionsUsed/Required đọc từ GLB vì fixture audit cũ chỉ lưu bounds; không sửa model/published metadata. Lượt matrix thiếu khai báo extension được lưu là invalid-fixture-missing-extensions.json và loại khỏi kết luận.

**Trạng thái cuối: BUNDLE PREPARED / REGRESSION NOT FULL PASS / DEPLOY HOLD.**

| Fixture | Kết quả |
| --- | --- |
| small | 17 pha PASS, Perspective/ISO HIT+MISS, in/out drift <0,001px, FOV35/1 cố định, reset/mode/Face và settled idle0. |
| 5towers | Cùng matrix 17 pha PASS; normal path không panel debug zoom, no new permanent RAF. |
| heavy interior | FOV/anchor zoom-in và surface in/out ổn, nhưng Perspective reference nằm ngoài clip interval (NDC z khoảng -76,8; near1200,19m > radius35,58m). Không PASS toàn fixture. |

Heavy native rollback legacyZoom=1 giữ đúng radius/near/far/FOV trước wheel như bundle; native FOV35→34,26855/radius35,576→35,408 sau wheel. Lỗi clipping tồn tại trước khi nạp zoom-wheel.js. Payload không sửa clipping, không được lấy kết quả local canonical adapter để chứng nhận release này.

Heavy perspective-tower lần đầu MISS, reverse sau hơn300ms HIT nên target mới được chọn: reference target cũ dịch20,923px; không phải phép đo drift của anchor mới, chưa đo reverse-hit drift trong harness này. Một số frame heavy bị throttle ~1Hz; không dùng số đo đó làm benchmark performance. Heavy cần kiểm tra lại sau khi xử lý framing/clipping riêng. School và pinch thật Tab S9 vẫn UNVERIFIED.

5towers benchmark visible1280×720 DPR1: 35 wheel/1 raycast; raycast309,5ms, handler avg15,42ms/p959,2ms/max314,8ms; frame zoom avg140,70ms/p95183,60ms; native orbit avg127,52ms. Idle sau khi đã settle trong matrix0 renders/events/hits. Không tuyên bố hết lag hay đạt native parity.

Evidence: .wrangler/zoom-release/evidence/summary.json, mỗi fixture prototype-regression.json, 5towers/prototype-sequence.json, heavy/default-regression.json; review.json và app-review.diff. Screenshot heavy-native-clipping.jpg và release-5towers.jpg.

Bước tiếp theo duy nhất được đề xuất: chuẩn bị một release bounds/clipping production riêng để review trước rollout zoom; không tự ghép fix vào payload ba file này. Chờ yêu cầu/duyệt của user, chưa deploy.

## SHA256 payload cố định

- app.js (21526 bytes): 25cc2f9c2bb10ac2312752e7a11bcd75fae6d599b6416e5a60056ec1d82aa966
- zoom-wheel.js (3874 bytes): 520cc1a47607956ec09b2001a1f88856dd1ed51e1ae313d4ac299af7471fc3fc
- zoom-interaction.js (4538 bytes): dd012619c117d1c0933ac0371686808a29a1b9175bfbf55b2ebdd5efb79f08d6

viewer-zoom-payload.zip chỉ chứa ba file này, không chứa manifest/docs/evidence.

ZIP SHA256: 51b20799d4a74d4d0532d27c4bc352ae1cee9ead9165095b5979b8b7c482c1e2.
