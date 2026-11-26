# Large-model performance prototype

Đây là nhánh thử nghiệm độc lập để đo `EXT_mesh_gpu_instancing`, chi phí edge
SketchUp và primitive consolidation. Nó không thay đổi `dist/current`, production publisher,
`TEST_MODEL.bat`, `DEPLOY_MODEL.bat` hoặc website đang deploy.

## Build artifact thử nghiệm

```powershell
npm run experimental:build -- "D:\GLB-TEST\5towers.glb"
```

Nguồn chỉ được đọc. Lệnh tạo các artifact local trong thư mục `artifact/`:

- `baseline.glb`: cleanup lossless chung, chưa instance;
- `instanced.glb`: cùng dữ liệu nhưng gom các mesh lặp tương thích bằng
  `EXT_mesh_gpu_instancing`;
- `full-edges.glb`: alias A/B của bản instanced, giữ mọi line primitive;
- `no-edges.glb`: bỏ toàn bộ line primitive, không đổi face;
- `reduced-edges.glb`: bỏ generic SketchUp `Edge`, giữ explicit `Polyline`;
- `consolidated.glb`: Reduced Edges và merge các triangle primitive tương thích
  trong từng shared Mesh definition.

Texture, material factors, transparency, normals và số tam giác render không bị
thay đổi. Mỗi artifact đều qua Khronos validation, triangle/material/transparency
checks và face-only bounds validation trước khi thay thế artifact cũ.

## Preview desktop và LAN

```powershell
npm run experimental:preview
npm run experimental:lan
```

Viewer thử nghiệm chạy ở cổng `8100`. Lệnh LAN tự in địa chỉ IPv4 để mở trên
Galaxy Tab S9. Có thể so sánh:

- `?variant=full-edges&quality=auto`
- `?variant=no-edges&quality=auto`
- `?variant=reduced-edges&quality=auto`
- `?variant=consolidated&quality=auto`
- `?variant=production&quality=balanced&audit=1` (đọc artifact production trong `dist/current`)
- `?variant=baseline&quality=auto`
- `/current/?model=../artifact/baseline.glb`

Overlay hiển thị draw calls, triangles, GPU geometries/textures, thời gian load,
first frame, FPS khi tương tác và bounds. Các nút A–E bật/tắt phân vùng. Nếu tên
Block/Tower trong nguồn không đủ tin cậy, viewer dùng phân cụm không gian xác
định theo trục ngang dài nhất.

Thêm `&audit=1` vào URL để bật API chẩn đoán `window.__largeModelAudit`. API này
đo object/geometry/program count, render CPU time, scene traversal,
`updateMatrixWorld`, frustum tests, raycast và framebuffer mà không tạo render
loop khi viewer đang idle.

## Phạm vi

- Direct Three.js chỉ dùng trong prototype này.
- Camera bounds dùng face geometry; construction polyline ở xa không làm lệch framing.
- Consolidation chỉ ghép triangle primitive có cùng material identity, index mode,
  attribute semantics/component type và không có morph target.
- Raycast trả về group, `instanceId`, XYZ và surface normal.
- Không có LOD, decimation, texture degradation, occlusion culling hoặc lazy load.
- Artifact thử nghiệm bị Git ignore và không được deploy.
