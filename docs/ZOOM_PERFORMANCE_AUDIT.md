# Zoom prototype / debug performance audit — 2026-10-03

Hoàn tất báo cáo và đối chứng DEFAULT: 2026-10-04.

Historical checkpoint trước burst-cache fix: raw reports/summary đã lưu ở reports/zoom-performance-before-cache/. Kết quả sau fix và giới hạn so sánh DPR ở docs/ZOOM_BURST_CACHE_FIX.md; output harness zoom-performance hiện đã có các lượt mới.

Measurement only. Không optimize, không đổi thuật toán zoom thường, không deploy/commit/push. Instrumentation chỉ được import với `zoomPerf=1` trên localhost/127.0.0.1; thí nghiệm raycast chỉ hoạt động khi có cờ audit này.

## Phương pháp và giới hạn

5towers sử dụng đúng `experimental/large-model-viewer/artifact/instanced.glb`, SHA256 `997E7A1D677DE81097B2F327D3689835DACF340788E275DBD07494CD7FAD879B`, 19,230,696 bytes. Viewport1280×720, DPR1.5, quality auto→balanced. Renderer ANGLE/AMD Radeon Graphics/D3D11. Camera Perspective reset về theta0°, phi75°, radius841.505247m, target(2.985535,80.578655,80.342964), FOV35°, interpolation-decay75.

Mỗi mode chạy ba lượt: reset/settle1s → idle5s → reset/settle1s → orbit5s → reset/settle1s → wheel5s → idle5s. Orbit dùng KeyboardEvent native ArrowLeft/Right, wheel dùng WheelEvent tại input element của model-viewer, cursor(520,380), delta±8px luân phiên mỗi250ms. Driver đặt mục tiêu30 input/s; main thread chậm làm số input thực nhận thấp hơn. Đây là input tổng hợp có kiểm soát, không phải đo độ trễ từ chuột vật lý đến màn hình; không khẳng định ba mode nhận cùng số wheel hay đi qua cùng camera trajectory. Mỗi phase bắt đầu cùng camera/model; thuật toán native và prototype vốn tạo trajectory khác nhau.

Frame time là khoảng RAF trên main thread, không phải GPU query/compositor presented-frame time. Render cost là wall time đồng bộ trong Three renderer.render(), gồm JS/driver wait; không phải số CPU/GPU utilization của process. Camera-change được đếm, render thực lấy scene.renderCount. Khoảng RAF>50ms được gọi là stall; không gọi đó là số dropped frames chính xác.

Avg ở bảng gộp theo số sample. p95 báo khoảng của p95 từng lượt, không giả làm pooled p95. Raw reports chứa số lượng/avg/p95/max từng phase; summary.json được tạo bởi scripts/summarize-zoom-performance.mjs. Audit RAF chỉ chạy trong phase hữu hạn và dừng khi DONE; panel kết quả chỉ cập nhật giữa/cuối các phase.

## 1–3. DEFAULT / PROTOTYPE / PROTOTYPE+DEBUG

| Mode | Orbit avg ms | Orbit p95 ms | Zoom avg ms | Zoom p95 ms | Zoom render/s | Zoom stall>50ms |
|---|---:|---:|---:|---:|---:|---:|
| DEFAULT |126.55|150.0–167.0|123.82|150.2–150.3|7.67|114/120 samples|
| PROTOTYPE |127.92|150.2–183.6|363.43|400.7–517.2|2.49|37/40 samples|
| PROTOTYPE+DEBUG |129.44|150.2–150.7|652.40|734.5–868.0|1.28|19/22 samples|

Orbit không đưa pointermove vào driver này, nên bảng orbit không chứa chi phí debug pointer tracking. Probe pointer riêng phía dưới xác định chi phí đó. Orbit tương đương giữa ba mode trong biến động các lượt; zoom không tương đương.

Chi phí renderer đồng bộ trong zoom: DEFAULT120.32ms, PROTOTYPE118.51ms, DEBUG132.05ms. Renderer báo11983 draw calls và3374793 triangles ở các probe có instrument info. Đây là baseline nặng có sẵn; không thay GLB/instancing để đo.

Idle-before: mỗi mode có0 camera-change,0 actual renders,0 raycast,0 debug serialization trong tổng15s; RAF khoảng16.75–17.05ms. Một stall83.3ms trong DEBUG idle, không đi cùng render/raycast/debug. Idle-after bao gồm tail damping và một debug timeout800ms; không gọi toàn bộ 5s ngay sau thao tác là hoàn toàn không có work.

## 4–5. Chi phí thêm

So sánh frame interval quan sát: prototype thêm239.61ms so với DEFAULT; debug thêm288.97ms so với prototype. Đây là chênh lệch trong protocol này, không phải hằng số cho mọi máy/model.

| Stage per wheel | Prototype avg ms | p95 ms theo lượt | +Debug avg ms | p95 ms theo lượt |
|---|---:|---:|---:|---:|
| Total handler |267.72|257.9–342.8|627.24|655.5–719.7|
| Anchor hit acquisition |256.89|246.6–331.5|310.81|322.2–364.1|
| Camera calculation |5.32|5.8–6.6|6.72|7.8–9.7|
| Projection + target/radius writes |5.39|7.1–7.2|6.67|7.0–9.2|
| Synchronous telemetry dispatch |0.04|0.1|302.96|323.1–358.1|

Handler +debug tăng359.52ms trong số đo, trong đó telemetry chủ yếu là debug.snapshot raycast. JSON/DOM phía dưới là thành phần nằm trong telemetry, không cộng lại vào total. Các khoảng avg/p95 không phải phép đo đối chứng đồng thời trên cùng CPU clock; không gán mọi biến động của hit acquisition/render cho DOM.

## 6–7. Raycast latency và số call

Read-only microbenchmark trên camera reset:20 hits avg251.26ms / p95273.20ms;20 misses avg5.72ms / p956.80ms. Trong wheel sequence prototype:40 hit calls cho40 wheel, avg256.85ms, p95 từng lượt246.6–331.5ms. Với debug:22 prototype hits +22 debug hits cho22 wheel, cộng3 debug hits sau timeout trong idle-after của3 lượt.

Một burst5s stationary trong probe không debug:13 wheel→13 raycasts. Với debug:8 wheel→8 prototype raycasts +8 debug raycasts trong phase; còn một delayed snapshot sau burst. Miss không debug:34 wheel chỉ1 prototype miss call; +debug36 wheel→1 prototype miss +36 debug misses.

Nguyên nhân cache không hiệu quả trên hit: `now` được lấy đầu handler; `gesture.time=now` được lưu trước telemetry. Raycast~257ms +render~120ms làm wheel kế tiếp tới sau>300ms, nên điều kiện burst timeout hết hạn. Một burst vật lý liên tục có thể bị phân loại thành các burst mới liên tiếp. Miss~6ms không gây điều này. Không phải camera-change tự gọi raycast.

## 8. JSON/DOM và pointer debug

Trong ba lượt wheel DEBUG: JSON avg0.045ms / p95≤0.1ms; DOM text mutation avg0.173ms / p95≤0.4ms. Đây là synchronous cost, chưa gồm style/layout/paint deferred; chưa có trace để tách chính xác reflow. Không kết luận layout cost bằng0.

Code chính xác:

- `begin()` chạy mỗi native wheel hoặc custom prototype-step; có snapshot raycast, JSON+DOM một lần.
- Một timeout800ms sau input cuối gọi snapshot/raycast và JSON+DOM một lần. Timer trước đó bị clear khi wheel kế tiếp tới.
- Không listener camera-change và không RAF trong zoom-debug.
- Trước wheel đầu tiên (`records.length===0`), mỗi mouse pointermove gọi snapshot/raycast và JSON/DOM. Sau khi có record wheel, mouse pointermove chỉ lưu pointer, không render debug snapshot nữa.

Pointer probe trước wheel:21 moves trong5s,0 renders,0 camera events; pointer handler avg247.67ms / p95279.10ms, raycast avg247.26ms. Sau wheel:212 moves/5s, handler avg0.212ms / p950.3ms,0 raycast/JSON/render/camera events. Debug vì thế có thể gây lag hover/drag trước lần scroll đầu tiên, độc lập với renderer.

## 9. Damping/callback cascade

Một wheel−72px, quan sát2s:

| Mode | Camera events | Actual renders | Raycasts | Debug JSON/DOM updates |
|---|---:|---:|---:|---:|
| DEFAULT |9|10|0|0|
| Prototype |4|5|1|0|
| Prototype+Debug |2|3|3 (1 prototype,2 debug)|2|

Ít callback hơn ở debug không có nghĩa mượt hơn: main thread bị block lâu, damping75ms tiến qua thời gian lớn trong ít frame. Không thấy chuỗi camera-change→raycast→camera-change tái nhập. Camera event frequency khi zoom trong sequence DEFAULT7.67Hz, prototype2.49Hz, debug1.28Hz; giảm cùng render frequency vì block, không tăng thành event storm.

DEFAULT probe stationary:42 wheel/5s, frame avg118.03ms /p95133.7ms; native wheel dispatch avg0.133ms /p950.2ms. Pointer trước/sau wheel không tạo camera events/render. Settled-idle5s:0 camera/render, frame avg16.76ms /p9516.8ms. Đây là đối chứng bổ sung một lượt, không thay bảng ba lượt phía trên.

## Thí nghiệm tần suất raycast (measurement-only)

`zoomPerfRaycast=burst` giữ cache cho toàn phase wheel5s, reset giữa phase, kể cả nếu việc xử lý chậm vượt300ms. `30hz` chỉ cache trong33.3ms. Không áp dụng vào mode zoom thường. Moving cursor9px trong burst-cache cố tình không lấy anchor mới — chỉ dùng kiểm chứng chi phí, không phê duyệt UX giữ anchor khi cursor đổi điểm.

| Policy, no debug | Stationary frame avg/p95 ms | Hit calls/wheel | Moving frame avg/p95 ms | Hit calls/wheel |
|---|---:|---:|---:|---:|
| Current |359.42 /417.40|13/13|377.05 /450.80|13/13|
| Once per logical burst |136.75 /167.40|1/36|140.18 /166.90|1/35|
| Throttle30Hz |436.85 /603.50|11/11|426.40 /550.70|11/11|

Burst handler avg17.12ms /p9513.3ms; first wheel vẫn max292ms. Avg lớn hơn p95 vì first-hit outlier; không che initial stall. Cải thiện stationary frame~62%; render baseline~120ms vẫn giới hạn độ mượt. Throttle30Hz không bỏ được call vì tốc độ thực đã thấp hơn30Hz. Số ms cao hơn ở lượt throttle không chứng minh throttling làm chậm: raw hit latency ở lượt đó cũng cao hơn (~320ms), không có giảm số call. Các policy experiments là một lượt exploratory5s, khác với ba lượt của main comparison.

## 10. Idle / permanent loop

Model-viewer vốn dùng Three setAnimationLoop; renderer.preRender kiểm tra scene mỗi RAF rồi shouldRender bỏ qua scene sạch. Có RAF nền~60 callbacks/s trong cả DEFAULT; không phải loop mới do zoom. Khi settled:0 actual renders,0 camera-change,0 repeated raycasts,0 JSON/DOM serialization. Native RAF callback trung bình khoảng0.06–0.08ms khi idle; về mức DEFAULT. Không có số process CPU% độc lập để khẳng định CPU utilization tuyệt đối.

Probe settled-idle5s của30Hz:0 wheel/camera/render/raycast/debug update, frame interval avg16.96ms /p9517.10ms. DEBUG pointer-after-wheel5s (sau single wheel được quan sát2s) cũng0 camera/render/raycast/JSON, xác nhận timeout cuối không lặp vĩnh viễn.

Prototype không thêm RAF/timer, debug chỉ có timeout800ms finite. Performance harness có RAF sampling hữu hạn do người dùng bấm nút, dừng sau phase; không được import khi thiếu zoomPerf. PerformanceObserver/probe wrappers chỉ tồn tại trên audit page.

## 11–13. Kết luận, fix nhỏ nhất, một hành động tiếp theo

Lag gồm baseline render nặng (~120ms/frame), cộng hit-test đắt bị burst timeout300ms làm lặp mỗi wheel; debug cộng thêm một raycast đắt mỗi wheel và raycast pointer trước wheel đầu tiên. JSON/DOM synchronous không phải chi phí chính. Tắt debug không chữa hết lag prototype.

Fix nhỏ nhất được đề xuất, chưa thực hiện: ghi mốc burst activity ở cuối handler (sau telemetry), thay vì timestamp đầu handler; giữ điều kiện cursor thay đổi6px và phép dolly hiện tại. Điều này loại chi phí handler khỏi thời gian idle được dùng để hết hạn burst. Thí nghiệm cache là bằng chứng định hướng, không thay cho regression/physical-wheel test của fix timestamp.

Một hành động tiếp theo duy nhất: áp dụng riêng fix mốc expiry burst trong prototype opt-in rồi đo lại cùng A/B; chưa sửa debug/renderer/GLB cùng lúc.

## Reproduce / files

- DEFAULT: http://localhost:8200/?model=./regression/5towers/model.glb
- PROTOTYPE: http://localhost:8200/?model=./regression/5towers/model.glb&zoomPrototype=1
- PROTOTYPE+DEBUG: http://localhost:8200/?model=./regression/5towers/model.glb&zoomPrototype=1&zoomDebug=1

Thêm `&zoomPerf=1` cho bộ đo, bấm Run3repetitions. Probe dùng Singlewheel+burstprobes. Policy thí nghiệm thêm `&zoomPerfRaycast=burst` hoặc `30hz` với zoomPerf=1, chỉ dùng để đo. Reports ghi local trong reports/zoom-performance; audit server riêng8200. Không dùng publish/optimizer để chạy audit.
