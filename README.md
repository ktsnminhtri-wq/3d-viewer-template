# Universal Local GLB Publishing Lab

Project gồm một pipeline Node.js chạy hoàn toàn cục bộ và một website tĩnh dùng Google `<model-viewer>`. Pipeline nhận file GLB ở bất kỳ đường dẫn nào, tạo artifact đã tối ưu/kiểm định trong `dist/current`, rồi viewer dùng artifact đó để preview.

Pipeline runtime không dùng AI. Codex chỉ hỗ trợ phát triển mã nguồn; lệnh publish không gọi dịch vụ AI và không cần phân tích thủ công cho từng model.

## Cài đặt

Yêu cầu Node.js 18 trở lên:

```bash
npm install
```

Không cần Blender, React, framework, Git LFS hoặc build frontend.

## QUICK TEST (Windows)

Kéo một file `.glb` từ Windows Explorer và thả vào:

```text
TEST_MODEL.bat
```

BAT sẽ publish/validate file, in summary ngắn và mở local preview. Đây là luồng **chỉ chạy local**: không `git add`, commit, push hoặc deploy. Dừng preview bằng `Ctrl+C`.

## QUICK DEPLOY (Windows)

Kéo một file `.glb` từ Windows Explorer và thả vào:

```text
DEPLOY_MODEL.bat
```

BAT sẽ publish/validate, chạy GitHub deploy an toàn cho artifact trong `dist/current`, rồi in URL Viewer, Model và Metadata có cache key từ SHA output. Deploy chỉ stage các file artifact cần thiết; các thay đổi working tree không liên quan được giữ nguyên.

Cả hai BAT đều xác định project root từ vị trí của chính BAT, xử lý đường dẫn tuyệt đối/có khoảng trắng, và không sửa, đổi tên hoặc xóa GLB nguồn. Nếu mở BAT bằng double-click mà không kéo file vào, cửa sổ sẽ hướng dẫn kéo một file `.glb` rồi dừng lại.

Hai workflow này chạy bằng Node.js và các công cụ glTF cục bộ, hoàn toàn không gọi AI/LLM hay inference service.

## Workflow cơ bản

```text
GLB nguồn ở bất kỳ vị trí nào
↓
npm run publish -- "<source.glb>"
↓
preflight
↓
complexity classification
↓
viewer-safe optimization
↓
validation
↓
dist/current
↓
npm run preview
↓
viewer?model=./dist/current/model.glb
```

### 1. Publish

Ví dụ Windows:

```bash
npm run publish -- "D:\Models\villa.glb"
```

Đường dẫn tương đối cũng được hỗ trợ:

```bash
npm run publish -- ".\exports\interior.glb"
```

Source không cần đổi tên hoặc chép vào project. Publisher chỉ đọc source và tạo một bản làm việc trong thư mục tạm riêng. Source không bị ghi đè, đổi tên hay xóa.

Publish thực hiện:

1. Kiểm tra đường dẫn, phần mở rộng và GLB header.
2. Chạy Khronos glTF Validator trên source.
3. Kiểm tra scene, primitive, số liệu không hữu hạn và world bounds.
4. Báo center, size, khoảng cách tới origin, texture và extension.
5. Chạy profile tối ưu `viewer-safe`.
6. Kiểm định candidate trước/sau.
7. Chỉ sau khi mọi kiểm định thành công mới thay `dist/current`.

Nếu publish thất bại, artifact thành công trước đó trong `dist/current` được giữ nguyên.

### 2. Output

```text
dist/
└── current/
    ├── model.glb
    └── metadata.json
```

`metadata.json` chứa SHA-256, kích thước byte, complexity class, optimization path, timing từng stage, counts trước/sau, bounds, texture summary, extensions, profile và validation warnings. Trường `publisher` ghi `codeSha256` — hash nội dung các module publisher (đã chuẩn hóa xuống dòng) cùng phiên bản thư viện chúng dùng — để biết artifact được tạo bởi code nào mà không phụ thuộc Git. File không chứa timestamp, đường dẫn máy, Git metadata hoặc nhãn do AI tạo. Các count và lựa chọn path là deterministic; timing là số đo thực tế nên có thể thay đổi nhẹ giữa các lần chạy.

Trong `dist/`, chỉ `dist/current/model.glb` và `dist/current/metadata.json` được phép đưa lên Git để GitHub Pages phục vụ đúng artifact đã kiểm định. Các artifact tạm hoặc output khác trong `dist/` vẫn bị loại khỏi Git. Deploy adapter đồng thời chép model đã kiểm định sang `model.glb` ở project root để giữ fallback tương thích cũ.

File `.nojekyll` ở root yêu cầu GitHub Pages phục vụ trực tiếp website tĩnh và các binary GLB, không đưa cây output qua bước xử lý Jekyll.

### 3. Preview

Sau khi publish thành công:

```bash
npm run preview
```

Preview mở:

```text
http://localhost:8000/?model=./dist/current/model.glb
```

Preview chỉ phục vụ artifact đã publish. Nó không:

- tìm hoặc tối ưu `model-new.glb`;
- ghi đè/xóa GLB nguồn;
- thay `dist/current/model.glb`;
- commit hoặc push Git.

Preview vẫn chèn Lighting Studio cục bộ. Save Lighting chỉ ghi `lighting-config.json` và bake thuộc tính ánh sáng vào production viewer; không chỉnh model, material hoặc texture.

### Chất lượng hiển thị và hiệu năng

Viewer có ba profile runtime, không sửa GLB và không giảm polygon:

- `High`: giữ độ phân giải render đầy đủ, bóng đổ theo cấu hình và sketch overlay tối đa DPR 2.
- `Balanced`: cho phép `<model-viewer>` tự hạ render scale tới 0.65 khi khung hình chậm, giảm nhẹ bóng đổ và giới hạn sketch overlay ở DPR 1.5.
- `Mobile`: cho phép hạ render scale tới 0.35, tắt bóng đổ động, vẫn giữ environment đã chọn và giới hạn sketch overlay ở DPR 1.

Mặc định `Auto` chọn profile bằng quy tắc cố định dựa trên thiết bị (touch/mobile, kích thước màn hình, DPR) và độ phức tạp trong `dist/current/metadata.json` (rendered triangles, draw calls, nodes và texture GPU ước tính). Với artifact `5towers`, desktop chọn `Balanced`; Galaxy Tab S9 dự kiến chọn `Mobile`. Có thể ép profile khi kiểm thử:

```text
?quality=high
?quality=balanced
?quality=mobile
?quality=auto
```

Lighting Studio trong local preview có dropdown **Quality** và phần debug cho biết profile đang được chọn, DPR/render scale thực tế, draw calls, triangles, texture GPU ước tính và thời gian load. Production không có panel này; trạng thái vẫn có thể đọc trong DevTools qua `window.__viewerQuality.getState()`.

Hai preset hiển thị phục vụ so sánh fidelity:

- `SketchUp-like / Faithful`: environment trung tính, tone mapping trung tính, exposure 1.0 và bóng mềm vừa phải.
- `Presentation`: dùng đúng cấu hình đã lưu trong `lighting-config.json`.

Mặc định production vẫn là `Presentation` để không âm thầm thay đổi lighting đã duyệt. Có thể kiểm tra preset trung tính bằng `?display=faithful` hoặc chọn trực tiếp trong Lighting Studio. Tham số này chỉ thay cách chiếu sáng/tone mapping; không sửa material, texture hay GLB.

Các ngưỡng texture ghi trong profile là ngân sách xuất bản tham khảo, không phải resize runtime. Trình duyệt luôn giải nén texture WebP lên GPU; đổi profile không thể giảm kích thước texture đã nằm trong GLB. Muốn thay ngân sách texture phải publish lại từ source trong một sprint riêng và kiểm tra hình ảnh trước/sau.

Để không tự mở trình duyệt:

```bash
npm run preview -- --no-open
```

Để review từ Galaxy Tab S9 trên cùng mạng Wi-Fi:

```bash
npm run preview:lan
```

Terminal sẽ in cả URL `Local` và một hoặc nhiều URL `LAN`. Mở URL `LAN` trên Tab S9. Windows Firewall có thể hỏi quyền cho Node.js; chỉ cho phép trên **Private networks**. Laptop và tablet phải ở cùng Wi-Fi và mạng không được bật client isolation.

Cách tương đương khi cần truyền host trực tiếp:

```bash
npm run preview -- --host 0.0.0.0
```

Đổi port bằng biến môi trường `PREVIEW_PORT` nếu cần.

## Viewer model parameter

Viewer hỗ trợ:

```text
?model=<relative-or-http-url>
```

Ví dụ:

```text
http://localhost:8000/?model=./dist/current/model.glb
https://example.com/viewer/?model=https://cdn.example.com/villa.glb
```

Chỉ URL `http:` và `https:` được chấp nhận. GLB ở domain khác phải được server nguồn cho phép CORS. Khi không có tham số `model`, viewer giữ fallback tương thích cũ là `./model.glb`.

Spatial sketch reference dùng URL model đã resolve làm identity thay vì giả định `surface:model.glb`.

## Chế độ nhìn kiến trúc

Thanh công cụ có hai lựa chọn chính và một trạng thái theo bề mặt:

- `Perspective`: phối cảnh thật với orbit, pan và zoom tự do. FOV mặc định là 35°; popover nhỏ cung cấp preset 35°/50°/70° và slider 20°–90°. Khi đổi FOV, camera radius được bù để giữ target và tỷ lệ hình gần như cũ.
- `ISO`: snap về góc isometric chuẩn 45°/35,264° với FOV gần trực giao 1°. Orbit không bị khóa; sau khi điều hướng, nhấn ISO lần nữa để quay lại góc canonical.
- `Face`: double-click hoặc double-tap một mặt để lấy hit point và surface normal, đặt hit point làm target rồi căn camera vuông góc với mặt. Kéo orbit sẽ thoát Face về Perspective; pan và pinch/wheel zoom vẫn hoạt động.

Double-click/double-tap được dành cho Face View thay vì focus đơn thuần. S Pen vẫn ưu tiên sketch và không kích hoạt Face View. `<model-viewer>` 4.0 không cung cấp public API để thay camera renderer thành `OrthographicCamera`, nên ISO và Face dùng near-orthographic FOV 1°; Perspective luôn dùng FOV thật. Trạng thái có thể kiểm tra bằng `window.__viewerViewMode.getState()`.

## Che khuất stroke 3D

Model và sketch được render trong hai WebGL canvas riêng, vì vậy overlay Three.js không thể đọc depth buffer nội bộ của `<model-viewer>`. `depthTest` của stroke chỉ có tác dụng với object trong sketch canvas, không thể tự che stroke phía sau công trình.

Surface stroke mặc định dùng chế độ `normal`: khi camera ổn định, các điểm đại diện của stroke được chiếu ra màn hình rồi kiểm tra bằng `positionAndNormalFromPoint()`. Nếu hit của model gần camera hơn điểm stroke, điểm đó bị loại khỏi line strip; các đoạn nhìn thấy ở hai phía vẫn được render. `xray` chỉ tồn tại như chế độ debug nội bộ, không có UI và không phải mặc định.

Để bảo vệ hiệu năng:

- occlusion chỉ được đánh dấu dirty khi camera thay đổi, không có vòng `requestAnimationFrame` riêng khi idle;
- model nhỏ có sampling throttle trong chuyển động và một lượt chính xác hơn sau khi dừng;
- model nặng như 5towers tạm ẩn surface stroke trong lúc orbit, rồi sampling sau khi camera ổn định;
- profile Mobile dùng ngân sách mẫu thấp hơn Balanced/High;
- guide-plane stroke và guide visual giữ nguyên semantics hiển thị của Trace Plane, không bị đổi sang surface occlusion.

Có thể xem thống kê nội bộ bằng `window.__sketchSpatialModel.getRendererState()`, gồm thời gian overlay render, số hit-test, thời gian occlusion, quality profile và việc model có dùng chính sách heavy-model hay không.

## Profile tối ưu viewer-safe

Publisher phân loại model bằng primitive, node, mesh, material, accessor, số triangle trung bình trên primitive và tỷ lệ hình học lặp lại:

- `SMALL`: cleanup tối thiểu; bỏ qua join, flatten và consolidation tốn phí.
- `MEDIUM`: pipeline an toàn tiêu chuẩn.
- `TEXTURE_HEAVY`: vẫn dùng pipeline an toàn tiêu chuẩn, nhưng được gắn nhãn riêng khi ít nhất ba tín hiệu texture/source/material vượt ngân sách để phản ánh đúng chi phí xử lý và GPU.
- `LARGE`: exact material dedup rồi primitive consolidation theo mesh, prune, dedup có mục tiêu, flatten và instancing.
- `HIGHLY_FRAGMENTED`: fast path giống `LARGE`, được chọn khi primitive/material/accessor vượt ngưỡng hoặc primitive rất nhỏ và phân mảnh.

Optimizer hiện làm:

- deduplicate material bằng so sánh sâu, chỉ bỏ qua tên exporter;
- với model lớn/phân mảnh, merge primitive tam giác chỉ khi cùng material identity, mode, indexed state, index component type, attribute semantics/layout và không có morph target;
- prune resource không dùng;
- deduplicate accessor/mesh có mục tiêu sau consolidation để tránh hashing khối lượng lớn trước khi giảm fragmentation;
- flatten transform an toàn và dùng `EXT_mesh_gpu_instancing` cho geometry lặp lại;
- resize texture lớn hơn 2048 px, giữ tỷ lệ;
- chuyển JPEG/PNG sang WebP;
- dùng quality 82 cho texture màu sRGB;
- dùng WebP lossless cho data texture;
- giữ nguyên rendered triangle count.

WebP effort dùng thang 0–100 của glTF Transform và được đặt thành 100, tương ứng effort 6 của Sharp/libwebp.

Profile chưa dùng Draco, Meshopt, KTX2, LOD hoặc geometry simplification.

## Validation

Preflight và candidate validation kiểm tra:

- GLB 2.0 header/chunk hợp lệ;
- Khronos glTF Validator không có error;
- có scene và ít nhất một scene-reachable primitive với POSITION;
- accessor không chứa NaN/Infinity;
- bounds hữu hạn;
- rendered triangle count không đổi;
- số element `POSITION`, `NORMAL` và `TEXCOORD_0` thực sự được index tham chiếu theo scene không đổi; phần tử storage không dùng được phép compact nhưng phải tạo warning;
- triangle phân bố theo primitive mode và core material properties không đổi;
- bounds trước/sau không dịch chuyển vượt tolerance;
- core material factors vẫn tồn tại;
- layout các texture slot và texture transform vẫn tồn tại;
- transparency được giữ khi có unique texture identity đáng tin cậy;
- output texture không vượt giới hạn profile;
- mọi payload JPEG/PNG/WebP đang được dùng phải giải mã được;
- optimizer không thêm required extension ngoài allowlist của profile.

Model có kích thước hoặc vị trí bất thường chỉ tạo warning nếu vẫn có thể publish an toàn.

## Repeatability

Với cùng source, cùng dependency lockfile, cùng môi trường và cùng profile, chạy publish hai lần phải cho cùng SHA-256 của `dist/current/model.glb` và cùng các count/decision fields. `preprocessingTimingsMs` là telemetry thực tế nên không byte-identical giữa các lần chạy.

- SHA-256 của `dist/current/model.glb`;
- complexity class, optimization path và các count trước/sau.

Native codec có thể cho output khác giữa hệ điều hành hoặc phiên bản Sharp/libwebp khác nhau. `package-lock.json` cần được giữ để cố định dependency cho mỗi môi trường.

## Deploy GitHub Pages

Sau khi publish và review bằng preview:

```bash
npm run deploy
```

Deploy là adapter riêng, không phải publisher. Nó:

1. Xác minh `dist/current` khớp metadata.
2. Yêu cầu preview receipt còn khớp.
3. Chép artifact đã kiểm định sang `./model.glb` theo cơ chế rollback an toàn.
4. Kiểm tra production viewer bằng local static server.
5. Chỉ stage allowlist file của project.
6. Commit `dist/current/model.glb`, `dist/current/metadata.json` cùng các file production cần thiết rồi push `origin/main`.
7. In URL viewer, model và metadata chính xác, kèm cache key lấy từ SHA-256 của output.

Phần này vẫn cố ý phụ thuộc Git, branch `main`, remote `origin`, giới hạn file 100 MiB và cấu trúc URL GitHub Pages. Đây là adapter legacy, không nằm trong publisher core.

Để bật GitHub Pages: vào **Settings → Pages → Deploy from a branch**, chọn branch **main** và thư mục **/ (root)**.

Project site có dạng:

```text
https://YOUR_USERNAME.github.io/REPOSITORY/
```

Với repository hiện tại, URL kiểm thử trên thiết bị khác là:

```text
https://ktsnminhtri-wq.github.io/3d-viewer-template/?model=./dist/current/model.glb&v=<output-sha-short>
```

Tham số `v` được viewer chuyển tiếp vào request tải GLB, giúp tránh cache model cũ. SHA rút gọn được in tự động sau mỗi lần deploy. GitHub Pages có thể cần vài phút sau khi push để cập nhật; nếu vẫn thấy bản cũ, mở URL mới được in ra hoặc refresh mạnh/xóa cache của trình duyệt.

## Kiểm thử một GLB thứ hai

```bash
npm run publish -- "D:\Models\tower.glb"
npm run preview
```

Kiểm tra `dist/current/metadata.json`, mở URL preview được in ra, thử Perspective với các FOV, ISO snap/orbit, Face View trên facade và roof, material, transparency và spatial sketch. Source `D:\Models\tower.glb` phải giữ nguyên SHA, tên và vị trí.

## Giới hạn đã biết

- GLB có external resource tương đối nằm trong cùng thư mục source được chép vào workspace và embed lại; URL resource từ xa hoặc đường dẫn thoát khỏi thư mục source bị từ chối.
- Chưa có visual regression bằng screenshot.
- Transparency chỉ được so sánh nghiêm ngặt khi texture có tên duy nhất đáng tin cậy; trường hợp khác được ghi warning.
- Byte-for-byte determinism áp dụng cho `model.glb` trong môi trường đã kiểm thử; telemetry timing trong metadata thay đổi theo từng lần chạy và native codec khác phiên bản có thể tạo output khác.
- Viewer và sketch vẫn tải model-viewer/Three.js từ CDN, nên preview UI cần Internet.
- GitHub deploy vẫn là adapter một repository; publisher core không có coupling Git/GitHub.

## Prototype hiệu năng cho model kiến trúc lớn

Prototype Direct Three.js nằm riêng tại `experimental/large-model-viewer` và
không tham gia production workflow. Dùng lệnh sau để tạo baseline, bản
`EXT_mesh_gpu_instancing`, ba biến thể edge và bản primitive-consolidated từ
một GLB chỉ-đọc:

```powershell
npm run experimental:build -- "D:\GLB-TEST\5towers.glb"
npm run experimental:preview
```

Để test trên thiết bị cùng Wi-Fi:

```powershell
npm run experimental:lan
```

Server in URL LAN ở cổng `8100`, giữ safe allowlist và không deploy. Chi tiết
phép đo, các URL so sánh, partition A–E và giới hạn prototype được ghi tại
`experimental/large-model-viewer/README.md`.

Khi `dist/current` đã có artifact production hợp lệ, benchmark viewer có thêm URL local:

```text
http://localhost:8100/?variant=production&quality=balanced&audit=1
```

Route này chỉ đọc `dist/current/model.glb` và `metadata.json`; experimental viewer vẫn tách khỏi production viewer và không tham gia deploy.

## Cloud MVP: R2 + Windows processing worker

Cloud MVP được bổ sung như một adapter độc lập; pipeline local hiện tại và `publisher-core` không bị thay thế. Luồng cloud là:

```text
cloud.html
  -> URL upload có chữ ký tạm thời
  -> Cloudflare R2 (source GLB)
  -> D1 job: QUEUED
  -> Windows worker trên laptop claim job
  -> publisher-core trong workspace riêng
  -> R2 (model.glb + metadata.json đã validate)
  -> D1 job: READY
  -> viewer hiện tại tải model qua Cloud API
```

D1 chỉ giữ project/job nhỏ và cho phép claim job nguyên tử; GLB không đi vào D1, GitHub hay Git. Cloudflare Worker không xử lý geometry. Laptop vẫn là máy xử lý duy nhất của MVP này.

### Project Dashboard MVP

`cloud.html` là dashboard không cần framework. Danh sách chỉ gồm các project được tạo trên trình duyệt hiện tại: `projectId` và edit token được giữ trong `localStorage`, sau đó gửi tới endpoint list để API xác minh. Edit token không xuất hiện trong URL chia sẻ.

Mỗi project có tên, ngày tạo/cập nhật, trạng thái job mới nhất, tên source và `current_job_id` của artifact READY đang hoạt động. Trang chi tiết cho phép chọn GLB, hiển thị tiến độ upload thật bằng `XMLHttpRequest`, tự poll `QUEUED -> PROCESSING -> READY`, mở viewer hiện tại và sao chép link chỉ-xem.

Các endpoint trình duyệt:

```text
POST /api/projects                         tạo project
POST /api/projects/list                    liệt kê project đã xác minh bằng edit token
GET  /api/projects/:projectId              trạng thái/detail public-by-link
POST /api/projects/:projectId/uploads      tạo URL PUT trực tiếp có thời hạn
POST /api/projects/:projectId/queue        tạo job sau khi upload xong
GET  /api/projects/:projectId/model        stream artifact READY hiện tại
GET  /api/projects/:projectId/metadata     metadata của artifact READY hiện tại
```

`view.html?project=<projectId>` là link chia sẻ viewer-only. Trang này kiểm tra project READY rồi chuyển sang production viewer với URL model của Cloud API; không sao chép renderer hoặc sketch code. Source GLB và object key không được trả về cho UI công khai.

Khi thay model, `current_job_id` cũ không đổi trong lúc job mới QUEUED/PROCESSING. Chỉ callback READY đã xác minh metadata, SHA và R2 object mới chuyển con trỏ này. Job FAILED chỉ cập nhật trạng thái mới nhất; viewer tiếp tục phục vụ artifact READY trước đó.

### Vòng đời job và an toàn dữ liệu

Job chỉ dùng bốn trạng thái `QUEUED`, `PROCESSING`, `READY`, `FAILED`. Claim sử dụng một câu lệnh D1 atomic và lease 20 phút. Worker heartbeat mỗi phút; nếu laptop/process tắt đột ngột, lease hết hạn và job có thể được claim lại sau khi worker chạy lại. Nếu worker chủ động nhận được lỗi publisher, job chuyển sang `FAILED` với thông báo đọc được.

R2 lưu dữ liệu theo cấu trúc:

```text
projects/<projectId>/source/source.glb
projects/<projectId>/current/<jobId>/model.glb
projects/<projectId>/current/<jobId>/metadata.json
```

Output dùng đường dẫn bất biến theo `jobId`. D1 chỉ chuyển `current_job_id` sau khi cả model và metadata tồn tại, SHA khớp và `validation.passed=true`; vì vậy một lần xử lý/upload lỗi không làm mất artifact READY trước đó. Source được tải vào `cloud-worker/jobs/<jobId>/source.glb`, hash trước và sau publish, và không bị publisher sửa. Mỗi job có `logs/worker.log`. Thư mục này, `.env`, `.dev.vars` và `.wrangler` đều bị loại khỏi Git.

### Chạy local development

Một lần duy nhất:

```powershell
Copy-Item .env.example .env
npm install
```

Trong `.env`, đặt ít nhất:

```dotenv
CLOUD_API_URL=http://localhost:8787
CLOUD_WORKER_TOKEN=<chuỗi-ngẫu-nhiên-dài>
CLOUD_POLL_INTERVAL_MS=15000
DEV_MODE=true
```

Mở ba terminal:

```powershell
# Một lần cho database local, và mỗi khi có migration mới
npm run cloud:migrate:local

# Terminal 1: Cloudflare Worker + D1/R2 local
npm run cloud:dev

# Terminal 2: viewer và trang upload trong safe static allowlist
npm run preview -- --no-open

# Terminal 3: worker xử lý trên laptop
npm run cloud-worker
```

Sau đó mở dashboard:

```text
http://localhost:8000/cloud.html?api=http://localhost:8787
```

Nhấn **Tạo dự án**, nhập tên, chọn `.glb`, nhấn **Tải lên và xử lý**, chờ `QUEUED -> PROCESSING -> READY`, rồi nhấn **Mở Viewer**. Để kiểm tra offline, tắt Terminal 3 trước khi upload: project hiển thị **Đang chờ máy xử lý** và job giữ `QUEUED`. Chạy lại `npm run cloud-worker`; job sẽ được xử lý bình thường. `START_CLOUD_WORKER.bat` là launcher Windows giữ console mở và hiển thị tiến trình; `Ctrl+C` dùng để dừng.

Chế độ local dùng endpoint upload giả lập trên Wrangler để kiểm thử, nên file có thể đi qua Worker local. Production luôn dùng presigned URL và upload thẳng từ browser tới R2, không proxy GLB lớn qua Worker edge.

### Thiết lập Cloudflare thủ công

1. Trong **R2 Object Storage**, tạo bucket private tên `architectural-models`. Không cần bật Public Development URL và không cần public bucket.
2. Trong **R2 -> Manage R2 API Tokens**, tạo token kiểu S3 với quyền **Object Read & Write**, giới hạn đúng bucket `architectural-models`. Sao chép ngay `Access Key ID` và `Secret Access Key`; secret chỉ hiện một lần. Sao chép thêm **Account ID** và endpoint S3 dạng `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`.
3. Trong **D1**, tạo database tên `architectural-model-jobs`. Sao chép Database ID vào `database_id` trong `wrangler.jsonc`.
4. Trong R2 bucket, cấu hình CORS cho các origin frontend, methods `GET`, `PUT`, `HEAD`, headers `Content-Type`, thời gian cache tùy chọn 3600 giây. CORS là bắt buộc cho browser PUT trực tiếp; model READY được Cloud API stream từ private R2 binding.
5. Thay `R2_ACCOUNT_ID`, `R2_ENDPOINT`, `R2_BUCKET`, `ALLOWED_ORIGINS` trong `wrangler.jsonc`. Không đặt secret vào `cloud-config.js` hay bất kỳ JavaScript frontend nào.
6. Tạo ba Worker secret bằng Wrangler: `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `CLOUD_WORKER_TOKEN`. Giá trị `CLOUD_WORKER_TOKEN` phải giống token trong `.env` của laptop.
7. Áp dụng migration rồi deploy API khi đã sẵn sàng (sprint này không tự deploy):

```powershell
npm run cloud:migrate
npx wrangler secret put R2_ACCESS_KEY_ID
npx wrangler secret put R2_SECRET_ACCESS_KEY
npx wrangler secret put CLOUD_WORKER_TOKEN
npm run cloud:deploy-api
```

8. Sao chép URL Worker, ví dụ `https://architectural-model-cloud-mvp.<subdomain>.workers.dev`, vào `CLOUD_API_URL` trong `.env` và `apiBaseUrl` trong `cloud-config.js`. Đây là URL duy nhất frontend cần biết; access key R2 không bao giờ được đưa vào browser.

Các biến `.env.example` đầy đủ:

- `CLOUD_API_URL`: Cloud API mà laptop worker gọi.
- `CLOUD_WORKER_TOKEN`: bearer token riêng giữa laptop và Cloud API.
- `CLOUD_POLL_INTERVAL_MS`: chu kỳ poll, mặc định/khuyến nghị 15000 ms.
- `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_ENDPOINT`: dùng cho Wrangler local và cấu hình/secrets Cloudflare; production secrets phải được đặt bằng `wrangler secret put`.
- `ALLOWED_ORIGINS`: danh sách origin frontend, phân cách bằng dấu phẩy.
- `VIEWER_BASE_URL`: URL viewer tham khảo cho môi trường cloud.
- `DEV_MODE=true`: chỉ dùng local; không đặt thành true ở production.

### Link chia sẻ và trạng thái laptop

Link chia sẻ viewer-only có dạng:

```text
https://ktsnminhtri-wq.github.io/3d-viewer-template/view.html?project=<projectId>
```

Project ID là capability public-by-link và người nhận không cần đăng nhập. Edit token chỉ nằm trong `localStorage` của trình duyệt đã tạo project, không xuất hiện trong link. Khi READY, nút **Mở Viewer** dùng viewer hiện tại với model URL từ Cloud API. Nếu laptop tắt, upload vẫn tạo job `QUEUED`; không có tối ưu nào xảy ra cho tới khi laptop và `npm run cloud-worker` hoạt động lại.

### Frontend production trên Cloudflare

Dashboard và share viewer production chạy bằng Cloudflare Workers Static Assets (nền tảng Cloudflare Pages mới) tại:

```text
https://app.tri-labs.com/
```

Các route chính:

```text
https://app.tri-labs.com/                              dashboard
https://app.tri-labs.com/cloud.html                   dashboard alias
https://app.tri-labs.com/view.html?project=<id>       share viewer-only
https://app.tri-labs.com/viewer.html?model=<url>      viewer hiện tại
```

Bundle production được build **từ một commit Git**, không bao giờ từ working tree, nên phần đang sửa dở không thể lọt lên production. `scripts/build-cloud-frontend.mjs` lấy các trang công khai (`cloud.html` → `/` và `/cloud.html`, `index.html` → `/viewer.html`, `view.html`, `privacy.html`, `terms.html`) rồi tự lần theo `<script>`, stylesheet và `import` để lấy đúng các file chúng dùng. Module debug chỉ được đưa lên nếu viewer trong commit thật sự import chúng; build từ chối các tên debug/prototype, GLB, `.env`, Wrangler và package files. `cloud-config.js` được tạo từ `deploy/frontend.production.json`; build dừng hẳn nếu khóa Clerk trong đó không phải khóa production `pk_live_…`.

Deploy frontend độc lập với publish model, Cloud API và GitHub:

```powershell
# Dry run: build commit, so từng file với app.tri-labs.com, in CHANGED / NEW / REMOVED
npm run cloud:deploy-frontend -- --ref <commit>
# Deploy thật, sau đó tự kiểm tra từng file live khớp byte
npm run cloud:deploy-frontend -- --ref <commit> --yes
```

Sau mỗi lần deploy, `deploy/frontend-live.json` ghi commit và hash từng file đang live; hãy commit file này. Lần deploy sau bị từ chối nếu site live đã lệch khỏi bản ghi (tức có người deploy bằng cách khác) trừ khi thêm `--allow-drift` sau khi đã kiểm tra. `--record` chỉ ghi nhận một commit đã khớp hoàn toàn với live, không deploy. Commit `6d806c6` là mốc production ngày 26/10 và build lại đúng từng byte bản đang live.

`wrangler.frontend.jsonc` chỉ cấu hình static assets và custom domain `app.tri-labs.com`. GitHub Pages cũ vẫn được giữ nguyên. `ALLOWED_ORIGINS` của API và R2 CORS giữ localhost, GitHub Pages cũ và thêm chính xác `https://app.tri-labs.com`; không dùng wildcard.

Luồng production hằng ngày:

```text
Mở https://app.tri-labs.com/
→ tạo/chọn project
→ upload GLB
→ chạy START_CLOUD_WORKER.bat trên laptop
→ chờ READY
→ mở Viewer hoặc sao chép share link
```

MVP chưa phải worker 24/7: muốn xử lý liên tục trong tương lai cần chuyển cùng contract job/publisher sang máy Windows luôn bật, VM/container có đủ RAM và codec, hoặc một dịch vụ compute riêng. Việc đó không yêu cầu thay storage model hay frontend, nhưng phải bổ sung quản lý retry/dead-letter, monitoring, quotas và secret rotation.

### Thumbnail dự án

Sau khi model và metadata đã validate rồi upload, Windows worker tạo ảnh nhận diện bằng Chromium headless và `<model-viewer>` local. Ảnh dùng góc kiến trúc 3/4 cố định, camera fit theo bounds rồi hiệu chỉnh khoảng cách bằng vùng nội dung render; không dùng source camera, sketch, guide, dashboard UI hay dịch vụ AI. Output là WebP 640×400, quality 82, lưu riêng theo job:

```text
projects/<projectId>/current/<jobId>/thumbnail.webp
```

API chỉ phục vụ thumbnail của `current_job_id` qua URL bất biến theo job:

```text
GET /api/projects/<projectId>/thumbnail/<jobId>
```

Thumbnail là output không bắt buộc. Nếu Chrome không tồn tại, model quá lớn vượt timeout hoặc screenshot/upload lỗi, worker ghi `THUMBNAIL WARNING` rồi vẫn gọi READY cho model đã validate. Dashboard tự hiện placeholder trung tính. Job thay thế FAILED giữ nguyên `current_job_id`, vì vậy model và thumbnail READY trước đó vẫn hoạt động; job thay thế READY mới chuyển cả hai sang job mới.

Các biến local tùy chọn:

- `THUMBNAIL_TIMEOUT_MS`: timeout model load, mặc định 45000 ms.
- `THUMBNAIL_BROWSER_PATH`: đường dẫn Chrome/Edge khi không nằm ở vị trí Windows thông dụng.
- `THUMBNAIL_DISABLE=true`: tắt khẩn cấp thumbnail mà không tắt xử lý model.

Chạy renderer độc lập để chẩn đoán:

```powershell
npm run thumbnail:generate -- "D:\Models\model.glb" ".\thumbnail.webp"
```

Worker in rõ các bước `PROCESSING MODEL`, `UPLOADING MODEL`, `GENERATING THUMBNAIL`, `UPLOADING THUMBNAIL`, `READY`. Nếu thumbnail lỗi, chuỗi kết thúc bằng `THUMBNAIL WARNING` rồi `READY`.

### Texture memory gate

Publisher giữ quality texture màu ở 82 và kích thước tối đa 2048 px. WebP dùng
effort 4 (giá trị profile 67), vì benchmark texture PNG alpha 4096×4096 cho
thấy thời gian encode giảm mạnh mà không thay đổi quality target. Sharp được
chạy qua hàng đợi có giới hạn; mặc định chỉ có một tác vụ JS vì libvips đã tự
song song hóa nội bộ. Texture WebP hợp lệ được pass-through. JPEG/PNG không quá
lớn cũng được giữ lại nếu WebP không tiết kiệm ít nhất 2%; GLB hỗn hợp
JPEG/PNG/WebP vẫn hợp lệ với `<model-viewer>`.

`metadata.json` schema v3 có thêm `textureMemory`:

- `encodedBytes`: byte texture nén nằm trong GLB.
- `estimatedDecodedBytes`: ước lượng RGB/RGBA sau decode.
- `estimatedWithMipmaps`: ước lượng decoded memory cộng mipmaps.
- `riskClass`: LOW, MODERATE, HIGH hoặc EXTREME cho thiết bị Galaxy Tab S9-class.
- `riskByDevice`: phân loại riêng cho phone, Galaxy Tab S9 và desktop.
- `mobileSuitability`: SAFE, CAUTION hoặc HIGH_RISK.
- `recommendedViewerProfile`: gợi ý profile viewer, không tự thay đổi renderer.

Ngân sách tham chiếu là 256 MiB cho phone, 768 MiB cho Galaxy Tab S9-class và
2 GiB cho desktop. LOW dùng tối đa 25% ngân sách, MODERATE tối đa 50%, HIGH tối
đa 100%, và EXTREME vượt ngân sách. Đây là ước lượng texture riêng, không phải
tổng RAM của tab/browser và không bao gồm geometry, framebuffer hay runtime JS.

Memory gate chỉ cảnh báo. Nó không làm publish thất bại và không tự giảm quality,
resolution, geometry hay tam giác. `TEST_MODEL.bat` in encoded/decoded/mipmap,
mobile risk và profile gợi ý. Cloud worker ghi cảnh báo tương ứng vào job log.
# R2 test model workflow (không dùng GitHub)

Kéo file `.glb` thả lên `UPLOAD_TEST_MODEL_R2.bat`. Cửa sổ giữ mở cho đến khi hoàn tất và nhấn phím để đóng. Hoặc chạy:

```powershell
npm run upload-test-model:r2 -- "D:\Models\tower.glb"
```

Luồng: nguồn bất biến → publisher production → kiểm tra metadata, SHA, kích thước và glTF → `dist/current` → R2 → mở viewer production. Không có giới hạn GitHub 100 MiB, không commit/push và không ghi D1. File nguồn không bị thay đổi. Publisher thay thế artifact local hiện tại như workflow publish bình thường.

Cấu hình local `.env` cần `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET=architectural-models` và `CLOUD_API_URL`. Endpoint được suy ra từ Account ID; không đưa credentials lên frontend.

Artifact nằm trong `test-models/YYYYMMDD-HHmmss-source-name-<128-bit-random>/model.glb` và `metadata.json`. Bucket vẫn private. Worker chỉ đọc hai file này, kiểm tra metadata PASS và kích thước model; không có route listing hoặc D1. URL có ID ngẫu nhiên là quyền truy cập chia sẻ: bất kỳ ai nhận URL đều có thể xem, nên giữ URL riêng tư. Không tự động hết hạn; muốn thu hồi hãy xóa đúng prefix test trong R2 dashboard.

Viewer: `https://app.tri-labs.com/viewer.html?model=<encoded-API-model-URL>&v=<output-SHA-short>`. Route Worker `/api/test-models/<testId>/model.glb` và `/metadata.json` cần được triển khai một lần. Không cần triển khai lại frontend. Viewer vẫn tải được model cross-origin; metadata của model remote hiện không dùng để chọn quality tự động.

Log: `logs/upload-test-model-r2-last.log`, không ghi credentials hoặc URL ký S3. Publish/validation lỗi thì không upload; upload một phần thì báo chính xác key còn lại; lỗi kiểm tra URL thì giữ artifact và báo key để kiểm tra thủ công. Upload dùng disk-backed Blob, không buffer toàn bộ GLB.

Trước upload, workflow tạo bản chụp tạm trên ổ đĩa, kiểm tra SHA/kích thước để tránh trộn dữ liệu khi có publish khác chạy đồng thời, và xóa bản chụp khi kết thúc.

Các workflow cũ giữ riêng biệt: `TEST_MODEL.bat` preview local, `DEPLOY_MODEL.bat` deploy GitHub, `UPLOAD_TEST_MODEL_R2.bat` test R2. Không thêm publish lần hai trong workflow R2.

## Product Shell: đăng nhập và project đa thiết bị

Implementation local dùng Clerk session + D1 account ownership. Dashboard lấy project từ tài khoản; legacy edit token chỉ dùng để chuyển ownership có xác minh. Public share vẫn mở không cần đăng nhập. Cần tạo Clerk application, cấu hình bindings và chạy E2E trước rollout; chưa deploy sprint này.

Xem [kiến trúc, setup, migration và hướng dẫn cross-device test](docs/PRODUCT_SHELL_AUTH.md). Chạy `npm run test:cloud-ownership` cho API integration và `npm run test:cloud-shell` cho UI smoke bằng fixtures.
