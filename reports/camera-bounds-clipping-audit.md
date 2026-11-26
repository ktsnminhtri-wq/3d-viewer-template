# Audit camera — ISO disappearance / Perspective lost model

Ngày: 2026-10-01. Chỉ chẩn đoán local. Không deploy, commit/push, sửa optimizer hay sửa GLB production.

Artifact SHA: `4105a14da4aa3d6e5df07e1cec3d735df102b823f3116f11fde5783b8128860d`.
Model-viewer 4.0.0; Chrome desktop headless, viewport screenshot 1258×802. Các ngưỡng dưới đây thuộc target/góc ISO cố định của phiên kiểm thử, không phải hằng số áp dụng cho mọi góc/model.

## 1. Ngưỡng ISO

ISO là pseudo-orthographic FOV 1°, theta 45°, phi 54.735610°. Target `[6.043735675,1.725000080,-6.800582221]`.

| Trạng thái | Radius m | Near m | Far m | Hit tâm | Hit distance m |
|---|---:|---:|---:|---|---:|
| Hiển thị rõ | 1285.355632 | 1200.192155 | 1200192.154662 | YES | 1284.488599 |
| Còn mảnh cuối | 1193.100000 | 1200.192155 | 1200192.154662 | YES | 1192.232966 |
| Mất toàn bộ | 1193.050000 | 1200.192155 | 1200192.154662 | YES | 1192.182966 |

Chiếu mọi vertex world-space của control theo hướng camera cho min=-7.140757184 m, max=5.402178099 m so với target. Do đó clipping bắt đầu tại R≈1205.594332761 m; ngưỡng toàn bộ geometry nằm trước near plane là R≈1193.051397478 m. Ảnh kiểm chứng bracket [1193.05,1193.10] m; không khẳng định độ chính xác rasterization vượt bracket này. Tại R=1190 hoặc 200 m ảnh chỉ còn nền.

Raycast vẫn thấy geometry vì nó không dùng near/far clipping của rasterizer. `loaded=true` và `modelIsVisible=true` cũng vẫn giữ nguyên; chúng không chứng minh pixel model đang được render.

## 2. Bounds

| Đại lượng | Metadata / analyzer | model-viewer instanced | Tỉ lệ |
|---|---:|---:|---:|
| X size m | 15.353471267 | 957238.938354492 | 62346.74× |
| Y size m | 3.350000155 | 82559.803833008 | 24644.72× |
| Z size m | 9.601164253 | 719926.595275879 | 74983.26× |

Metadata center: `[6.043735675,1.725000080,-6.800582221]`.
model-viewer center: `[-478119.468322754,-40779.902770996,359310.827362061]`.
Sai lệch tâm Euclidean: 599480.028188 m. Metadata diagonal: 18.415589483 m.
Model-viewer framing sphere radius: 600096.077331 m.

Metadata và analyzer instanced/uninstanced có bounds giống nhau. model-viewer uninstanced trả dimensions đúng; sai lệch center mỗi trục <3.3e-10 m.

`scripts/camera-audit-bounds.mjs` cố ý bỏ qua instance matrices và tái tạo **đúng** min/max/size/center sai của model-viewer. Mesh gây outlier có EXT_mesh_gpu_instancing. Không có bằng chứng geometry output bị sai; transform của instance là phần bắt buộc để tính bounds đúng.

## 3. Mã gây lỗi

- `ModelScene.updateBoundingBox()` và `updateFraming()` gọi Three.js `reduceVertices()`.
- Hàm này duyệt POSITION rồi áp `mesh.matrixWorld`, nhưng không duyệt từng instance và không áp `instanceMatrix`.
- Vì base geometry có tọa độ lớn được bù bằng instance transform, bounds và framing sphere bị phình rất lớn.
- `controls[$updateCameraForRadius]()` dùng `max(scene.farRadius(), maximumRadius)`; far=2×giá trị đó.
- `SmoothControls.updateNearFar()` không giữ near=0 mà đặt near>=far/1000.
- `app.js:applyNearOrthographicBounds()` còn đặt maximumRadius=radius×100, độc lập với lỗi instancing.

Như vậy near plane không được tính từ khoảng cách camera hiện tại: nó bị chi phối bởi scene bounds và maximum orbit radius. Chỉ chỉnh target không sửa được lỗi này.

## 4. ISO → Perspective và Reset

Ở lượt chẩn đoán R ISO=200 m, target và theta/phi giữ nguyên khi chuyển Perspective. FOV 1°→35°; radius 200→5.535617705 m theo `tan(FOV/2)`. Near lại thành 1200.192155 m. Không có target jump trong phép đo này; clipping là nguyên nhân mất model.

Perspective Reset của instanced dùng `__instancingCamera` lấy **metadata bounds.center**, radius tính từ metadata diagonal với FOV framing 30° (viewer actual FOV35°): R=35.576186976 m, góc 0°/75°. Near vẫn 1200.192155 m nên reset vẫn trắng. Adapter hiện chỉ chỉnh target và orbit limits, không sửa scene framing sphere.

Fallback khi không có instancing framing: target=`defaultTarget` (quality metadata `bounds.cameraTarget` khi đọc được), orbit=`defaultOrbit` chứa auto radius do model-viewer tính. Trong control, reset target `[3.564502671,0.917751264,-7.257301410]`, R=28.090992943 m, near=.280909929 m; ảnh model hiện bình thường. `getDimensions()` còn dùng cho adaptive zoom sensitivity, không phải trực tiếp cho reset target.

Control chuyển từ ISO zoom rất gần R=5 m sang Perspective: radius bị clamp thành .176987370 m; near=9.679814508 m, vẫn mất model. Reset tiếp theo sửa near về .280909929 m và model hiện lại. Đây là rủi ro giới hạn orbit/auto framing khi đổi FOV, không phải target bị thay.

## 5. Control không instancing

Control tạo bằng `uninstance()` vào `experimental/camera-audit/control/model.glb`; không thay file nguồn/production.

- Rendered triangles: 2122223→2122223.
- Stored triangles: 1676427→1676427.
- Materials: 915→915; material signatures và phân bố triangle/material giống nhau.
- Texture bytes: 17632234→17632234; hashes từng texture giống nhau.
- Referenced attribute counts giống nhau; bounds giống nhau.

Không instancing: Perspective reset hiển thị đúng. ISO vẫn mất khi zoom gần: FOV1°, entry radius1014.918097 m; maxCameraOrbit101491.809727 m tạo far202983.619453 m, near202.983619 m. R200 còn một phần, R80 mất hoàn toàn nhưng raycast YES. Vì vậy bỏ instancing toàn cục **không** giải quyết trọn vẹn ISO.

## 6. Loại trừ / thí nghiệm nhân quả

Ở R200 instanced, không đổi model/target/FOV/material/visibility/frustum flags; chỉ sửa projection clipping tạm trong browser thành near=.4 m, far400 m, model xuất hiện ngay. Chuyển Perspective khiến near tự quay lại1200 m và model biến mất.

Đây là thí nghiệm chẩn đoán, không phải đề xuất dùng các số .4/400 cố định cho production. Nó chứng minh mất hình đến từ clip planes, không phải mất WebGL context, opacity, overlay, quality profile hay scale. Model scale vẫn `[1,1,1]`, tất cả2281 mesh visible; loaded/visible vẫn true. Overlay debug pointer-events:none và được ẩn lúc chụp ảnh; sketch overlay không thay đổi. Không sửa frustumCulled; khôi phục clipping vẫn làm model hiện lại nên không có bằng chứng culling độc lập.

## 7. Fix nhỏ nhất đề xuất — chưa triển khai

Giữ model-viewer, instancing và optimizer. Cần sửa cả hai nguồn gây near plane sai:

1. Adapter bounds/framing instance-aware: dùng bounds metadata đã xác thực cho scene bounds/framing/clipping, hoặc bản vá hẹp trong model-viewer tính đúng instance matrices. Chỉ sửa cameraTarget/getDimensions bên ngoài không đủ: internal `farRadius()` vẫn sai. Public API hiện không có setter near/far hoặc scene bounds; private-symbol access chỉ dùng audit, không coi là hợp đồng production. Nếu chọn adapter private phải pin version và có test fail-safe, hoặc ưu tiên patch hẹp dependency được quản lý.
2. Bỏ max radius×100/min radius×.001 vô điều kiện trong ISO; suy ra dải zoom từ metadata extent, target, FOV và kiểm tra near luôn nằm trước mặt gần nhất trong dải cho phép. Không tăng clipping range tùy ý; không clamp ISO trên1200m để che lỗi bounds.
3. Khi đổi mode giữ target/theta/phi như hiện tại, tính radius/FOV và orbit limits cùng một framing source; tránh fallback auto lấy bounds sai hoặc limits từ FOV cũ. Reset dùng metadata đã xác thực trong cả hai mode.

Không redesign UX, không disable instancing toàn cục, không sửa geometry và không migrate renderer.

## Files / evidence

- Debug overlay: `camera-debug.js`, nhập có điều kiện trong `app.js`; preview allowlist thêm đúng file này. Mặc định không xuất hiện.
- Local audit scripts: `scripts/camera-audit-*.mjs`.
- Evidence: `experimental/camera-audit/runtime-report.json`, `threshold-report.json`, `support.json`, `ignored-instance-bounds.json`, `control-comparison.json` và PNG screenshots.
- Preview debug: `http://localhost:8000/?model=./dist/current/model.glb&cameraDebug=1`.
- Không triển khai fix trong audit này.

Bước tiếp theo duy nhất: phê duyệt một bugfix hẹp cho instance-aware framing/clipping và ISO orbit limits, giữ nguyên renderer/model/publisher.
