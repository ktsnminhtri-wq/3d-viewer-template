# Cache zoom anchor per wheel burst — 2026-10-04

Checkpoint lịch sử opt-in. Desktop wheel đã được promote mặc định local trong docs/DESKTOP_ZOOM_DEFAULT.md; production chưa deploy. Cache semantics bên dưới vẫn giữ, Face View wheel và diagnostics gate đã cập nhật ở sprint promotion.

Local opt-in only; không deploy/commit/push, không thay default. Các thay đổi trước sprint trong working tree được giữ nguyên.

## Bug và bản sửa

Timestamp cũ ghi ở đầu handler. Raycast khoảng250ms và telemetry debug đắt làm timeout300ms bị tiêu hao ngay trong xử lý, nên wheel liên tục lấy hit mới. Nay timestamp ghi sau tính toán, ghi target/radius và synchronous telemetry. Timeout vẫn300ms; không thêm timer hay RAF cho cache.

Wheel đầu lưu hit/miss, XYZ anchor (miss dùng target), pointer, mode và queued goal. Các wheel tiếp theo dùng cùng anchor. Ngưỡng6px Euclidean so với pointer lúc lấy anchor được giữ để bỏ qua jitter nhỏ. Pointermove vượt6px chỉ invalidates, không raycast; wheel tiếp theo mới lấy hit. Wheel cũng kiểm tra ngưỡng, kể cả không nhận pointermove.

Invalidation: pointerdown, keyboard interaction, model load/src, reset, Perspective/ISO; Face View bỏ qua prototype và xóa cache. MutationObserver và kiểm tra đầu wheel phát hiện external camera-target/camera-orbit/field-of-view/src khác state đã ghi. Không dùng camera-change để invalidate: damping của chính prototype không được làm mất cache. Drag pan/orbit invalidates ngay pointerdown. Observer chỉ phản ứng attribute change, không polling.

Debug prototype-step dùng hit và anchor trong telemetry cho cả before/after. After chỉ chiếu XYZ đã cache; không dò surface lần hai. Không lấy raycast hover trước wheel khi bật prototype. Debug standalone và native touch/pinch giữ semantics cũ; cached hitNormal hiện null vì zoom chỉ dùng vị trí. Telemetry hitXYZ sau zoom thể hiện anchor cache, không phải hit mới tại pixel hiện tại.

Phép dolly, queued-goal guards, min/max, scale, FOV và zoom symmetry không thay đổi. Touch/pinch vẫn native. Không ghi GLB, optimizer, instancing, clipping/framing, auth/cloud, texture, section/plane/sketch.

## Kiểm thử

10 tests PASS:6 math/guard tests cũ,3 runtime cache tests và1 debug cache test. Runtime tests giả lập hit và telemetry mỗi phần350ms, kiểm tra reuse/idle expiry, cache miss, pointer jitter/significant movement, external target, reset/load/mode/pointerdown/keyboard. Debug test xác nhận0 raycasts cho immediate/delayed snapshot hit/miss và hover prototype.

Benchmark dùng cùng5towers artifact và camera reset, viewport1280×720, ba lượt idle5s/orbit5s/wheel5s/idle5s. Cùng synthetic keyboard/wheel driver như audit. DPR hiện1 thay vì1.5 trong audit trước; so sánh DEFAULT/B/C mới dùng cùng DPR1. Không diễn giải chênh lệch với audit cũ là tác động riêng của code. p95 là khoảng p95 từng lượt, không pooledp95. Main-thread RAF interval không phải GPU presented-frame latency; render wall time không phải process CPU%.

| Mode | Orbit avg / p95 range ms | Zoom avg / p95 range ms | Wheel : hit-tests (3 bursts) | Hit-test total ms |
|---|---:|---:|---:|---:|
| DEFAULT |79.31 /83.5–150.1|83.88 /83.4–133.7|173 :0|0|
| PROTOTYPE |105.74 /117.0–167.0|145.97 /167.0–234.3|101 :3 (1,1,1)|776.6|
| PROTOTYPE+DEBUG |107.90 /147.0–150.1|132.39 /136.1–301.4|112 :4 (1,2,1)|990.1|

Trước sửa (DPR1.5): prototype40 wheel/40 hit-tests; debug22 wheel/44 hits trong wheel phase và3 delayed debug hits. Sau sửa debug raycasts riêng bằng0, cả trong wheel và idle-after. Burst thứ2 debug lấy2 hits; input pointer/mode cố định, timeout vẫn có thể hết hạn khi main-thread delivery bị ngắt hơn300ms (max RAF gap634.2ms ở lượt này). Không hứa mọi burst vật lý luôn đúng1 hit khi runtime có stall lớn.

Handler prototype avg20.16ms, p95 từng lượt17.5–38.2ms, first-hit max281.8ms. Debug handler avg17.67ms, p95 từng lượt11.3–253.6ms, max285.3ms; một lượt ít events có2 first-hit costs khiến p95 cao. Hit latency vẫn đắt: prototype avg258.87ms, debug247.53ms. Fix loại việc lặp, không làm raycast đầu burst nhanh hơn.

Render wall avg DEFAULT80.98ms, prototype117.38ms, debug104.45ms. Prototype còn cao hơn DEFAULT62.09ms (~74%); debug cao hơn48.51ms (~58%). Đạt dải130–160ms mong muốn về số tuyệt đối, nhưng chưa đạt ngang baseline mới. Các mode có camera trajectory và số wheel thực nhận khác nhau; orbit cũng khác79.31→105.74/107.90ms dù không dùng cache. Không gán toàn bộ chênh frame cho thuật toán cache, và không coi debug nhanh hơn prototype là lợi ích của debug.

Idle-before mỗi mode tổng15s:0 camera/render/raycast/debug, RAF avg16.71–17.16ms. Idle-after còn damping tail (DEFAULT17 renders/14 events, prototype13/10, debug17/14 tổng3 lượt), không có raycast. Debug final timeout chỉ serialize/project một lần sau burst, không refresh cache. Settled regression5s hoàn toàn0 camera/render/raycast/JSON. Model-viewer RAF nền có sẵn; không thêm permanent custom RAF.

Raw mới và summary: reports/zoom-burst-cache/. Raw audit trước được giữ ở reports/zoom-performance-before-cache/. Thư mục zoom-performance là output harness hiện hành, có thể chứa probe cũ; không dùng probe cũ làm bằng chứng sau fix.

Regression5towers Perspective: facade520,380; detail503,355; tower880,350 đều HIT, drift0px sau settle; background1250,250 MISS, target không đổi, drift~5.7e-14px. ISO facade/detail HIT, drift~3.13e-12px; cùng pixel tower880,350 là MISS ở bố cục ISO, nên không coi đó là ISO tower HIT PASS. ISO background MISS, target không đổi. FOV Perspective35° và ISO1° giữ nguyên. Settled idle5s regression:0 camera events/render/raycast/debug update.

School không chạy lại do harness trước treo; không chặn sprint. Heavy interior dist/current smoke-test trên local8200: loaded, wheel tại580,400 HIT, radius30.620609→27.706673m, FOV35° giữ nguyên, cached anchor drift0px sau settle. Đây là smoke một wheel, không phải benchmark heavy hay physical-device certification. SHA256 dist/current giữ4105A14DA4AA3D6E5DF07E1CEC3D735DF102B823F3116F11FDE5783B8128860D;5towers giữ997E7A1D677DE81097B2F327D3689835DACF340788E275DBD07494CD7FAD879B.

## Một hành động tiếp theo

Kiểm tra wheel burst bằng chuột thật trên5towers (prototype opt-in), xác nhận cảm giác giữ anchor và đổi điểm quan tâm; chưa thay default.
