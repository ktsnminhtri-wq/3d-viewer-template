# Hit-anchored zoom — prototype local, 2026-10-03

Checkpoint lịch sử: desktop wheel đã thành default local, zoomPrototype=1 không còn bắt buộc. Xem docs/DESKTOP_ZOOM_DEFAULT.md cho rollback legacyZoom=1, Face View fixed-FOV wheel và diagnostics gate; chưa deploy production.

Trạng thái: đã triển khai opt-in; small và 5towers có số đo runtime. School chưa xác nhận vì tab không phản hồi trong hai lần tải (auto và mobile). Chưa đạt toàn bộ test matrix để thay default. Không deploy/commit/push.

## 1. Zoom cũ

Model-viewer 4.0.0 wheel đổi cả radius và FOV, target cố định, không raycast cursor. App đổi sensitivity theo các band radius/diagonal. ISO dùng Perspective camera FOV 1°, nên radius rất lớn và bị xếp vào band overview. Chi tiết trong ARCHITECTURAL_ZOOM_AUDIT.md.

## 2. Prototype

Chỉ import khi `zoomPrototype=1` trên localhost hoặc 127.0.0.1. Wheel capture chặn native wheel sau khi tính được bước hợp lệ; Face View bỏ qua và vẫn native. Không sửa native pinch/pan.

Với anchor A, target T, eye E và scale s:

`T' = A + s(T-A)`; `r' = sr`; giữ theta/phi. Suy ra `E' = A + s(E-A)`.

Vì hướng từ eye tới A không đổi và FOV cố định, A giữ nguyên vị trí màn hình ở trạng thái cuối. Native interpolation-decay 75 làm chuyển động mượt; không thêm inertia hay RAF.

## 3–4. FOV và hit

FOV wheel Perspective giữ 35° trong test, ISO giữ 1°. Prototype không ghi field-of-view; điều chỉnh FOV chủ động vẫn dùng UI hiện có. Raycast positionAndNormalFromPoint lấy surface gần nhất dưới cursor. Miss dùng target hiện tại. Anchor được giữ trong burst tối đa 300 ms giữa các tick, rồi lấy lại; di chuyển cursor trên 6 px cũng lấy lại anchor. Pointerdown/load/reset/chuyển mode xóa burst.

## 5. Drift A/B

Viewport 1280×720; mỗi phép đo dùng wheel −72 px, đọc sau 800 ms. A/C/D và lateral B reset về cùng radius 841.505247m, target (2.985535,80.578655,80.342964), FOV 35°. Drift đo cùng điểm 3D ban đầu, không so hit mới sau zoom.

| Case 5towers | Cursor | Cũ px | Prototype px |
|---|---|---:|---:|
| A facade giữa | 520,380 | 7.917605 | <0.001 |
| B facade bên phải, overview | 925,350 | 18.360194 | <0.001 |
| C chi tiết facade | 503,355 | 8.918617 | <0.001 |
| D tower tách rời | 880,350 | 15.523422 | <0.001 |
| E nền trống | 1250,250 | <0.001 | <0.001 |
| ISO facade | 520,340 | 20.409138 | <0.001 |
| B facade sát mép màn hình | 1210,300 | 36.762577 | <0.001 |

E đo projected target ở giữa màn hình, không có surface dưới cursor. Prototype E ghi nhận sau chuỗi chuyển tower, nên radius ban đầu khác baseline; chỉ xác nhận target không dịch. B sát mép được tạo bằng 11 tick native / 8 tick prototype từ overview: góc nhìn gần tương đương, không phải camera state giống hệt (native r737.552533/FOV20.642418°, prototype r421.572703/FOV35°). Không dùng hàng này làm phép so matched-state.

## 6. Tốc độ và guards

Wheel pixel/line/page chuẩn hóa; line=18 px theo native, page=chiều cao viewer. s=exp(clamp(delta×0.0012,−0.1,+0.1)). Khoảng dịch theo eye–anchor tự nhỏ dần khi gần surface; Perspective thêm cap 0.2 diagonal/tick, target shift ≤0.08 diagonal/tick, surface gap 0.002 diagonal. ISO dùng scale tương đối, không cap khoảng dịch world theo radius khổng lồ của camera 1°; đổi radius ≤10.52%/tick, ảnh vẫn gần orthographic.

Giữ min/max radius từ adapter hiện có. Reject số không hữu hạn, radius ngoài giới hạn, bounds không hợp lệ. Nếu đã trong surface gap thì không zoom tiếp vào, không tự đẩy camera ra. Guards dùng queued goal thay vì rendered state còn đang nội suy. Không thay canonical bounds hoặc clipping.

## 7. Đối xứng

Small Perspective: 841.505247195→771.851557988→841.505247195m; target delta khoảng 1.5e−14m, drift 0px.

5towers Perspective D: cùng radius round-trip; target delta 2.8e−14m, drift <0.001px. ISO: 30403.300661544→27886.736371300→30403.300661544m; radius delta 3.6e−12m, target delta khoảng 3.4e−13m, drift <0.001px. Caps/min/max hoặc đổi anchor có thể phá đối xứng — không hứa perfect reversal trong các trường hợp đó.

## 8–10. Kết quả model/mode

- Small: root model.glb 10,181,408 bytes, facade và round-trip Perspective đạt. Đây cũng là cảnh các tower, không phải model hình khối độc lập; không coi small/5towers là hai cảnh kiến trúc khác nhau.
- 5towers: artifact instanced có sẵn 19,230,696 bytes; giữ đúng instancing. A/B facade, chi tiết, tower bên phải, nền trống, mép màn hình và ISO đạt số đo cuối; chuỗi zoom facade giữa → tower bên phải target dịch dần, drift <0.001px.
- Perspective: r841.505→771.852, FOV35 giữ nguyên; native r841.505→832.055 nhưng FOV35→33.359683. Prototype là dolly.
- ISO: orientation giữ nguyên; r30403.301→27886.736, FOV1 giữ nguyên. Native r30403.301→27711.829 và FOV1→0.939507.
- School: source có sẵn 116,295,720 bytes; hai lần load đến UI 88% rồi trình duyệt không phản hồi khi lấy ảnh, cả auto và quality=mobile. Đã đóng tab treo. Không có drift/FOV runtime để tuyên bố PASS; chưa chẩn đoán nguyên nhân tải.
- Heavy interior: không mở thêm trong lần prototype này sau hai lần school làm browser không phản hồi. Audit cũ có baseline nhưng không coi là prototype regression PASS.

## 11. Touch/pinch

Chưa triển khai pinch mới và chưa test Tab S9. Native pinch vẫn có thể đổi FOV ngay cả khi bật prototype; native pan giữ nguyên. Có thể áp dụng scale từ tỉ lệ khoảng cách hai ngón với anchor tại centroid, giữ anchor trong gesture và phối hợp pan; cần sprint/test riêng.

## 12. Giới hạn / validation

6 node tests PASS: anchor invariance nhiều scale, inverse wheel, miss target, guard extreme delta, ISO scale, input/unit normalization, queued burst tiến tới gap và radius bounds. Syntax PASS. Không có write GLB/clipping/optimizer/auth/cloud. SHA256 dist/current/model.glb vẫn `4105A14DA4AA3D6E5DF07E1CEC3D735DF102B823F3116F11FDE5783B8128860D`.

Drift hiện đo khi ổn định sau 800ms, chưa đo peak drift trong nội suy hoặc cảm nhận bằng chuột vật lý. Raycast phụ thuộc private scene bridge của bản model-viewer đã pin. Surface-gap là bảo vệ quanh anchor, không phải collision system đầy đủ (đặc biệt fallback nền trống hoặc đổi surface). Chưa xác nhận clipping cực gần, toàn bộ school, heavy interior hoặc S9. Không tuyên bố đã ngăn mọi khả năng mất model.

## 13. URLs

Server fixture riêng: `node scripts/camera-audit-server.mjs`, port8200. Chỉ đọc file có sẵn; không publish/optimize, không thay dist/current. `npm run preview` vẫn chỉ phục vụ artifact validated dist/current ở8000.

| Model | Current | Prototype |
|---|---|---|
| small | http://localhost:8200/?model=./regression/small/model.glb&zoomDebug=1 | http://localhost:8200/?model=./regression/small/model.glb&zoomPrototype=1&zoomDebug=1 |
| school | http://localhost:8200/?model=./regression/school/model.glb&zoomDebug=1 | http://localhost:8200/?model=./regression/school/model.glb&zoomPrototype=1&zoomDebug=1 |
| 5towers | http://localhost:8200/?model=./regression/5towers/model.glb&zoomDebug=1 | http://localhost:8200/?model=./regression/5towers/model.glb&zoomPrototype=1&zoomDebug=1 |
| current interior | http://localhost:8000/?model=./dist/current/model.glb&zoomDebug=1 | http://localhost:8000/?model=./dist/current/model.glb&zoomPrototype=1&zoomDebug=1 |

Nhấn ISO để thử ISO, Đặt lại giữa các case để cùng camera state. Debug hiện before/after hit/target/radius/FOV, wheel/scale, projected anchor và drift; chỉ event + một timeout sau interaction, không permanent RAF.

## 14. Một hành động tiếp theo

Hoàn tất phiên A/B local bằng chuột thật trên school trong trình duyệt desktop phản hồi tốt, theo cùng case matrix; giữ prototype opt-in trong lúc kiểm thử.
