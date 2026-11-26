# Architectural zoom audit — 2026-10-03

Audit local, không deploy/commit/push. Chưa thay hành vi zoom hoặc clipping. Overlay tạm: `http://localhost:8000/?model=./dist/current/model.glb&zoomDebug=1`. Bỏ zoomDebug khỏi URL để không tải overlay. Chỉ thêm zoom-debug.js, import có điều kiện cuối app.js và watch/allowlist trong preview-server.mjs; không thay model, material, instancing, optimizer hay camera adapter.

## Luồng hiện tại

App wheel handler chỉ đánh dấu userNavigationStarted, passive. Native model-viewer 4.0.0 SmoothControls xử lý wheel: deltaY × (18 nếu deltaMode=1, còn lại 1) × 0.04 × zoomSensitivity / 30 × inputSensitivity (mặc định 1). Không chuẩn hóa deltaMode=2 theo chiều cao trang, không clamp riêng cho burst trackpad. Sensitivity app đổi theo radius/diagonal: <.12 → .22, <.6 → .34, <1.8 → .50, còn lại .65; cập nhật theo camera-change, có bước nhảy giữa bands.

Native adjustOrbit đổi đồng thời goalRadius và goalLogFov. FOV nhân exp(deltaZoom), clamp vào min/max FOV; radius phụ thuộc khoảng cách đến min hoặc max radius và khoảng log FOV tương ứng. Hai chiều zoom dùng giới hạn khác nhau, không phải cặp biến đổi nghịch đảo. Không có raycast con trỏ trong onWheel. Target không đổi trong wheel; pan/recenter/double-click có thể đổi target ở các luồng riêng, nên không kết luận target bị khóa toàn bộ navigation.

Perspective: canonical min=.01D; max=3D/(2sin(35°/2)) tại framing. ISO dùng camera Perspective FOV 1°, radius đổi theo tan(FOV/2) để giữ framing; min=D, max=3D/(2sin(.5°)). FOV native vẫn có thể thay trong .5°–90°, không được khóa ở 1° cho wheel. ISO r/D lớn do FOV nhỏ nên bị phân loại overview dù đang xem chi tiết. interpolation-decay=75ms là tham số damping, không phải thời gian settle chính xác; adapter audit không thêm inertia hay RAF.

FOV button hiển thị perspectiveFieldOfView lưu trong app, không phản ánh mỗi thay đổi FOV do native wheel: runtime 33.360° trong khi button vẫn 35°. Chưa sửa UI trong audit.

## Runtime reproduction

Model validated hiện tại: TEXTURE_HEAVY interior 166,268,368 bytes, diagonal 18.415589m. Viewport 1280×720. Model thực tế không phải five towers và không có mái kín; vùng phía trên/parapet được dùng như top-region proxy, không tuyên bố đã test một roof riêng hoặc tháp khác. Case E dùng nhóm hình học tách rời bên phải.

Các case Perspective đều reset trước wheel -72px. Target giữ nguyên (6.043735675, 1.72500008, -6.800582221). Tất cả có radius 30.620609 → 30.276734m và FOV 35 → 33.359683°, kể cả miss.

| Case | Pointer px | Hit trước | Kết quả |
| --- | --- | --- | --- |
| A facade | 660,430 | YES | Fixed target; hit dưới cursor trượt trên facade |
| B top-region proxy | 600,290 | YES | Fixed target; ray có thể đổi sang surface khác sau zoom |
| C background | 500,180 | NO | Cùng radius/FOV step như facade |
| D viewport edge | 1250,660 | NO | Cùng step, không tự hướng về model |
| E other group | 880,410 | YES | Fixed target; không tiến theo nhóm được trỏ |

ISO facade hit tại 650,460, wheel -72: radius 1106.312276 → 1008.375279m; FOV 1 → .939507°; target giữ nguyên. Sau đó background 500,130, wheel +72: radius → 1037.878803m, FOV về 1°; không trở lại radius 1106.312276. Top-region 706,367 tiếp tục wheel -72: radius 1037.878803 → 946.102473m; FOV .939507°; hit sau zoom trên mặt ngang normal≈(0,1,0), target giữ nguyên. Đây là bằng chứng scale/lens/radius coupling và sự bất đối xứng, không phải kết luận clipping.

Overlay ghi pointer, hit YES/NO + XYZ/normal, target/radius/FOV trước và sau 650ms, diagonal, raw delta/mode/normalized delta, native deltaZoom, radius step, sensitivity và limits. Chỉ dùng event handlers + timeout hữu hạn; không có permanent RAF/interval. Burst chỉ finalize record cuối để không tạo hàng loạt timers; record trước trong burst có thể chưa có after. Before được capture trước native wheel handler, sau là actual interpolated camera.

## So sánh ba mô hình

| Model | Cảm giác / giới hạn |
| --- | --- |
| A fixed-target radius | Dễ kiểm soát overview nếu FOV cố định; không neo chi tiết lệch tâm. Current còn trộn lens zoom nên không phải radius-only A |
| B zoom-to-cursor | Giữ điểm màn hình dưới con trỏ; cần chọn depth/plane fallback khi không hit |
| C hit-anchored dolly + target following | Dùng surface depth thật, phù hợp đi từ tổng thể đến chi tiết; target di chuyển có giới hạn thay vì snap |

Khuyến nghị C kết hợp neo màn hình của B: khi bắt đầu gesture lấy hit hợp lệ, dolly với FOV ổn định, bù target/eye để điểm hit không chạy về screen center; pivot theo hit từ từ. Chỉ lerp target về hit mà không bù projection chưa đủ đảm bảo zoom-to-cursor. Cache anchor trong gesture tránh đổi giữa tường/roof/nhóm qua từng raycast; miss dùng current target, không kéo về một điểm background tùy ý. Giới hạn step theo eye-to-hit depth và D, không chỉ r/D; min gap trước surface, reverse step đối xứng, decay ngắn và không permanent RAF. ISO giữ FOV 1° và điều chỉnh scale/distance theo visible span r*tan(FOV/2), không dựa radius lớn để chọn sensitivity.

[Rhino zoom](https://docs.mcneel.com/rhino/8mac/help/en-us/commands/zoom.htm) mô tả focus tại cursor ban đầu; [Blender navigation](https://docs.blender.org/manual/en/5.0/editors/preferences/navigation.html) có Zoom to Mouse Position + Depth. Đây là cơ sở so sánh, không khẳng định mọi cấu hình/mọi phần mềm có thuật toán giống nhau. Native source đối chiếu đúng [model-viewer v4.0.0 SmoothControls](https://github.com/google/model-viewer/blob/v4.0.0/packages/model-viewer/src/three-components/SmoothControls.ts).

## Touch / Tab S9

Source audit: hai pointer dùng delta separation ×50/viewer height ×.04×sensitivity; gọi cùng native adjustOrbit nên cũng đổi radius/FOV. Hai ngón đồng thời kích hoạt pan và movePan từ dx/dy của pointer; không raycast pinch center cho zoom anchor. Một pinch có thể vừa scale vừa dịch target do pan; không kết luận target cố định cho toàn gesture touch. Native resetRadius khi kết thúc tương tác dùng center-screen ray riêng; đây không phải pinch-center anchoring.

Overlay quan sát touch centroid/separation được chuẩn bị nhưng **chưa chạy pinch thật trên Tab S9**, không thay thế bằng mouse wheel hoặc giả lập desktop. Test cần so sánh pinch cùng center và pinch có centroid dịch chuyển, hit/miss, Perspective/ISO, không để S Pen/sketch nhận nhầm gesture.

## Quyết định / một next action

Chưa prototype thay hành vi trong lượt này: audit đã chỉ rõ coupling và cần một baseline so sánh riêng. **Next action duy nhất: prototype local opt-in hit-anchored dolly với FOV khóa theo mode**, so sánh against current bằng cùng delta/cursor và đo screen drift, không trộn clipping. Không deploy/commit/push.
