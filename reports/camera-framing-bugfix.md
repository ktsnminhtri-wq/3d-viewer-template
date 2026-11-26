# Instance-aware camera framing / clipping — kết quả bugfix

Ngày 2026-10-01. Chỉ local; không deploy, commit/push. Production GLB SHA vẫn `4105a14da4aa3d6e5df07e1cec3d735df102b823f3116f11fde5783b8128860d`.

## 1. Mã thay đổi

- `camera-framing.js`: kiểm tra metadata bounds, tính fit/orbit limits và clipping bằng hàm thuần.
- `instancing-camera.js`: thay adapter cũ chỉ sửa target bằng adapter bounds/camera. Dùng metadata cho tất cả model khi hợp lệ, không chỉ model có instancing. Giữ snapshot bounds gốc để audit.
- `app.js`: ISO limits từ canonical diagonal; adaptive zoom dùng cùng diagonal; giữ target/hướng khi đổi mode. ISO→Perspective có khoảng cách bảo vệ để không chuyển mắt vào model. Phân biệt FOV khai báo và FOV thực sau điều chỉnh aspect, tránh nhân FOV khi đổi mode trên màn hình dọc.
- `camera-debug.js`: thêm canonical bounds, boundsSource và trạng thái adapter.
- Preview allowlist và hai danh sách đóng gói viewer thêm `camera-framing.js`. Đây chỉ là inclusion của dependency viewer, không thay Cloud API/R2/D1 hoặc deploy.
- Thêm unit tests và regression harness local; fixtures/report/PNG nằm trong thư mục experimental bị gitignore.

## 2. Metadata bounds

Chấp nhận schema2/3 với validation.passed=true, center/size/min/max hữu hạn, size và center khớp min/max, diagonal>0. Không đổi schema metadata. Request metadata có timeout10 giây; thiếu/không hợp lệ thì fallback model-viewer và cảnh báo. Không tính hash toàn GLB trong browser: metadata phải là artifact report tương ứng do publisher cung cấp.

Reset target dùng canonical center; radius dùng bounding-sphere fit với FOV35°, thống nhất với default Perspective. Heavy reset radius30.620609 m. Diagonal18.415589 m được dùng cho camera và adaptive zoom.

## 3. Clipping

Public model-viewer4.0.0 không cung cấp setter near/far. Adapter truy cập duy nhất scene/camera đã pin phiên bản, kiểm tra contract trước khi dùng, chain `scene.onBeforeRender` hiện có. Hook chạy trước khi Three.js dựng frustum, nên cả clipping và frustum sử dụng projection mới.

Không sửa mesh/instance/material, không sửa vertex traversal của dependency và không thay renderer. Không chạm AR/XR camera. Framing sphere radius/center được sửa theo bounds thật và camera target; idealAspect=1 tương ứng conservative sphere framing.

Gọi D là metadata diagonal, d là khoảng cách thực camera đến canonical center đã chuyển sang scene world-space:

```
extent = 0.55 × D
epsilon = max(0.0001 × D, 0.000001 m)
near = max(epsilon, d - extent)
far = max(2 × epsilon, d + extent)
```

0.55D là bán kính sphere0.5D cộng10% margin. Epsilon0.0001D cho heavy≈1.84mm. Khi camera ở xa trong ISO, near cũng ở gần model, tạo depth interval hẹp và ổn định; không dùng near quá nhỏ với far hàng nghìn mét. Khi đi vào sphere trong Perspective, near giảm theo scale thực. Không có near/far khổng lồ hard-coded hay far/1000 floor.

## 4. ISO limits

Giữ FOV khai báo1°, góc ISO45°/54.735610°, orbit sau snap vẫn được phép.

```
fit = D / (2 × sin(FOV/2))
ISO minRadius = 1 × D
ISO maxRadius = 3 × fit
```

Min1D giữ camera ngoài centered bounding sphere khi zoom, nhưng với FOV1° view span chỉ≈1.75% diagonal: vẫn soi chi tiết rất gần. Max3fit cho khoảng zoom-out3 lần framing toàn model; tại FOV1° ratio max≈171.89D, là hệ quả của projection, không phải current radius×100. Không tăng max mỗi lần bấm ISO.

Heavy: min18.415589 m, max3165.446841 m, fit1055.148947 m. Default chuyển Perspective→ISO giữ framing nên radius≈1106.312276 m, nằm trong limits.

## 5. Perspective / transitions

Perspective min0.01D, max3fit(35°). Khi đổi ISO/Face→Perspective, giữ nguyên target/theta/phi, đổi FOV và radius bằng tỷ lệ tangent; nếu radius tương đương đưa mắt vào model thì dùng tối thiểu0.55D + khoảng cách target→canonical center. Đây là fallback an toàn khi đổi mode, không hạn chế zoom Perspective thủ công xuống min0.01D.

Heavy ISO close18.415589→Perspective radius10.128574 m. School ISO close1270.940445→Perspective699.017245 m, thay vì mắt lọt xuống dưới mặt đất do bounds center của source nằm dưới ground. Reset tiếp theo vẫn dùng canonical center/radius như ban đầu.

## 6. Kiểm thử

Chrome desktop/headless; thêm viewport portrait800×1280 cho heavy/control. Không khẳng định đã test phần cứng S9 trong sprint này.

| Model | ISO medium/close | Perspective close | Hai chiều transition | Reset | Face + Reset |
|---|---|---|---|---|---|
| Heavy interior instanced | PASS | PASS | PASS | PASS | PASS |
| Heavy control uninstanced | PASS | PASS | PASS | PASS | PASS |
| 5towers artifact instanced đã có | PASS | PASS | PASS | PASS | PASS |
| school nguồn | PASS | PASS | PASS | PASS | PASS |
| model nhỏ9.71MiB | PASS | PASS | PASS | PASS | PASS |

50 trạng thái regression cuối: hit-testYES, hit distance nằm trong near/far, contextLost=false, scale[1,1,1], radius/FOV hữu hạn. Đối chiếu PNG xác nhận model được render. Ở ISO sát một bức tường phẳng, crop giữa ảnh có thể đồng màu vì mặt tường chiếm toàn màn hình; ảnh toàn viewport vẫn có cạnh model, không phải nền trắng do clipping.

Heavy Perspective Reset: near20.492035 m / far40.749183 m. Heavy ISO min: near8.287015 m / far28.544164 m. Heavy ISO→Perspective tại khoảng cách bảo vệ: near0.001842 m / far20.257148 m. Instanced và uninstanced dùng cùng target/limits/clipping; texture/material/geometry của control và production không đổi.

5towers nguồn nguyên bản có176712 node, bị nghẽn tải trong browser trước camera test. Regression sử dụng artifact instanced đã có trong repo; SHA nguồn đã kiểm tra khớp `D:/GLB-TEST/5towers.glb`. Không chạy optimization mới cho regression. School source tải chậm (237774 render meshes) nhưng đã hoàn tất các test.

3/3 unit tests PASS: metadata rejection/acceptance, scale-based ISO limits, clipping enclosure. Syntax và diff whitespace checks PASS.

Evidence: `experimental/camera-audit/fixed-heavy-report.json`, `fixed-regression-5towers-small.json`, `fixed-regression-report.json`, PNG tương ứng. Debug local `http://localhost:8000/?model=./dist/current/model.glb&cameraDebug=1`.

## 7. Giới hạn còn lại

- Public `getDimensions()`/bounding box center của instanced vẫn sai; adapter không sửa raw box. Debug phân biệt rõ metadata active với raw model-viewer. Framing sphere và clipping đang dùng scale thật.
- Bridge phụ thuộc model-viewer4.0.0 và các scene/camera internals hẹp. Nâng version cần chạy regression, không tự coi public API đảm bảo contract.
- Không có metadata hợp lệ thì fallback library bounds; instanced có bounds sai vẫn cần report tương ứng. Console cảnh báo và debug hiển thị source fallback.
- Metadata canonical giả định viewer không áp thêm scale/orientation tùy ý; UI hiện tại không có các thao tác đó. Không thêm hỗ trợ AR/XR trong sprint này.
- Chuyển từ ISO zoom cực sát sang Perspective có thể zoom-out vừa đủ để mắt nằm ngoài sphere; target và hướng không đổi. Đây là thay đổi có chủ đích để tránh mất model.
- Không sửa bottleneck tải/render của school hoặc 5towers nguồn; không chạm optimizer, instancing generation, texture, KTX2 hoặc cloud runtime.

Bước tiếp theo duy nhất: review local trên Galaxy Tab S9 qua preview LAN, tập trung ISO sát tường→Perspective→Reset và Face View.
