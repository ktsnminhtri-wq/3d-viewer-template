# Default desktop hit-anchored zoom — 2026-10-04

Local promotion, chưa deploy/commit/push. User sprint ghi nhận physical mouse test “tạm ổn”; không nâng nhận xét đó thành chứng nhận toàn bộ thiết bị/model. Các benchmark/regression dưới đây là synthetic input, không đo subjective feel của người dùng.

## Default và rollback

Viewer nay import zoom-prototype.js mặc định trên mọi hostname, không cần zoomPrototype=1. Tên module giữ để tránh đổi đường dẫn và tài liệu cũ. zoomPrototype=1 vẫn tương thích nhưng không còn chức năng opt-in. legacyZoom=1 bỏ import và khôi phục native wheel; rollback ưu tiên kể cả có zoomPrototype=1. Không có toggle dành cho khách hàng.

Desktop wheel/trackpad scroll: hit-anchored dolly, Perspective FOV hiện tại cố định, ISO FOV1° cố định. FOV UI riêng vẫn chỉnh chủ động như cũ. Face View wheel dùng cùng phép dolly gần orthographic và giữ hướng/FOV1°, thay vì native lens zoom; dblclick vào Face View và thoát bằng UI vẫn do app hiện có xử lý. Nếu camera/bounds/step chưa hợp lệ, wheel bị chặn thay vì rơi xuống native FOV zoom.

Pinch, touch pan, S Pen/tablet pointer gestures vẫn native; không đăng ký touch zoom mới. ctrl+wheel (thường là browser/trackpad pinch) bỏ qua dolly, invalidate cache và đi native. Vì vậy fixed-FOV rule áp dụng scroll wheel, không hứa FOV cố định cho native pinch/ctrl+wheel. Chưa kiểm thử pinch thật trên Tab S9.

## Cache và diagnostics

Giữ300ms inactivity tính từ cuối handler sau telemetry, ngưỡng con trỏ6px. Hit/miss lấy một lần rồi giữ anchor trong burst; miss dùng current target. Pointer/key/load/reset/mode và external target/orbit/FOV/src invalidate. Event viewer-view-mode-change bổ sung invalidation ngay khi vào Face View. Không dùng camera-change damping để raycast hay clear cache. Cache không cần timer/RAF.

Normal path không gọi projectAnchor để debug, không phát zoom-prototype-step, không tạo zoom debug DOM/JSON. zoomDebug=1 mới bật telemetry; debug dùng chung cached hit, không raycast thêm khi default anchored wheel. Diagnostic hover raycast chỉ tồn tại trong legacyZoom+zoomDebug. zoomPerf=1 chỉ import harness trên localhost/127.0.0.1, bounded RAF khi bấm Run; production normal không import benchmark. Reports cũ giữ nguyên.

App wheel navigation marker chuyển sang window capture trước handler để nhận wheel bị chặn native propagation, không làm mất userNavigationStarted. Canonical bounds, camera-framing và clipping code không đổi.

## Phạm vi file thay đổi sprint này

- app.js: default import/rollback và wheel navigation marker.
- zoom-prototype.js: debug-gated projection/event; ctrl+wheel native; Face View fixed-FOV dolly; chặn native fallback; mode invalidation.
- zoom-debug.js: nhận biết anchored default/legacy, không hover raycast ở default.
- zoom-performance.js: phân loại default mới; regression in/out, edge, transitions, Face View, visibility và normal-path probes; promotion suite một repetition.
- scripts/camera-audit-server.mjs: lưu reports promotion theo fixture, chỉ local.
- scripts/zoom-burst.test.mjs: bổ sung normal diagnostics-off, native pinch bypass, mode events và bounds chưa ready.
- scripts/zoom-debug-cache.test.mjs: kiểm tra diagnostic cache khi URL không có zoomPrototype.
- scripts/summarize-desktop-zoom.mjs: kiểm tra số liệu runtime (FOV, anchor drift, clip interval, idle, cache), tạo summary mới.
- docs/DESKTOP_ZOOM_DEFAULT.md, PROJECT_HANDOFF_CURRENT.md, docs/HIT_ANCHORED_ZOOM_PROTOTYPE.md, docs/ZOOM_BURST_CACHE_FIX.md: trạng thái mới và header checkpoint lịch sử.
- reports/zoom-desktop-promotion/: số liệu mới. Không stage các file ngoài scope.

## Validation / giới hạn

15 unit/runtime tests PASS (zoom math/cache/debug gate và3 clipping/framing tests có sẵn). Tổng hợp scripts/summarize-desktop-zoom.mjs xác nhận3 fixtures PASS cho FOV, drift, reference-point clip interval, mode/Face/reset và settled idle. Không thay GLB, optimizer, instancing, clipping/framing, auth/cloud, texture/KTX2, sketch/plane/section, materials hoặc thumbnail. Production chưa có thay đổi; cần đưa zoom-prototype.js/zoom-interaction.js (và diagnostic zoom-debug.js nếu phục vụ flag) vào bundle viewer lúc chuẩn bị rollout. Không sửa build/auth/cloud hay dùng deploy adapter trong sprint local này.

| Fixture | Perspective | ISO | Reset / mode switch / Face View |
|---|---|---|---|
| small (root artifact, cùng cảnh tower với5towers) |HIT facade/detail/tower; background/edge MISS; drift<0.001px; FOV35°|HIT facade/detail/tower; drift<0.001px; FOV1°|PASS, wheel sau transition giữ FOV|
| 5towers instanced |HIT facade/detail/tower; background/edge MISS; drift<0.001px; FOV35°|HIT facade/detail và tower bổ sung650,350; drift<0.001px; FOV1°|PASS, Face wheel giữ1°, exit Perspective35°|
| heavy interior dist/current |HIT facade/detail/khối bên cạnh; các MISS fallback; drift<0.001px; FOV35°|Các HIT/MISS trong matrix; drift<0.001px; FOV1°|PASS, không mất model trong ca đo|

Mỗi case reset camera, wheel−72px rồi+72px sau settle. Các reference point ở trong clip interval (NDC depth−1..1); near/far hữu hạn hợp lệ. Không coi đó là kiểm tra mọi mặt geometry/collision hay mọi mức zoom cực gần. ISO pixel880,350 và probe950,470 trảMISS; vẫn dùng target fallback an toàn, không tuyên bố mọi pixel nhìn thấy đều raycast HIT. Supplement650,350 có HIT. Matrix chính5towers giữ ở matrix-main.json; supplementary ở iso-tower-probe.json.

Lightweight benchmark5towers,1 repetition,1280×720 DPR1, visible tab: zoom5s36 wheel/1 hit-test, hit total289.40ms; frame avg136.26ms /p95167.10ms; orbit avg123.07ms /p95150.30ms. Handler avg13.71ms /p958ms, max294.40ms (first hit outlier làm avg>p95). Không khẳng định parity DEFAULT native hoặc cải thiện thống kê so audit cũ; chỉ xác nhận cache không bị raycast-per-wheel và cost ở dải prototype trước. Một lượt background-throttled~1Hz/5 hits cho5 wheels bị loại, lưu riêng background-throttled-sequence.json; không gọi đó là cache regression.

Idle-before5s0 renders/events/hits; idle-after có damping tail4 renders/3 events,0 hits. Settled-idle5s trong cả3 fixtures0 camera/render/raycast/debug. Normal-path debug panel false, không có debug JSON/DOM/hit samples; normal handler không tạo diagnostic projection/event. Model-viewer RAF có sẵn vẫn chạy, không thêm custom permanent RAF.

Raw/summary: reports/zoom-desktop-promotion/. Heavy và5towers GLB hashes khớp checkpoint trước; root small giữ559245F943793A87DAE051675831F072D27940BBC6EE875C7AFF5CDA547756A0. Manual test “tạm ổn” từ người dùng là evidence cảm giác, còn matrix synthetic trên không chứng nhận chuột/trackpad mọi máy, Tab S9, pinch, peak interpolation drift hay school.

School đã thử tải lại: UI88%, lần đọc state tiếp theo timeout, đã đóng tab; không có school wheel PASS. Raw checkpoint school-status.json. Rollback smoke legacyZoom=1 xác nhận native wheel−72px giữ target, radius841.505→832.055m, FOV35→33.359683°, drift7.9176px; đây là semantics cũ được khôi phục, không coi FOV change trong rollback là regression mới.

FOV UI smoke: chọn preset70° bằng UI, wheel−72px trên default (không zoomPrototype) giữ70°, radius378.924→347.560m, anchor drift1.14e-13px. Raw custom-fov-smoke.json. Chỉ kiểm tra độc lập FOV UI, không thêm preset hoặc thay UI.

Local final URL: http://localhost:8200/?model=./regression/5towers/model.glb

Rollback: http://localhost:8200/?model=./regression/5towers/model.glb&legacyZoom=1

## Một hành động tiếp theo

Chuẩn bị bundle deploy riêng viewer để review, giữ nguyên các thay đổi ngoài scope và chờ approval trước deploy.
