# KTX2 / Basis GPU texture prototype

Đây là prototype cô lập. Production publisher vẫn dùng WebP; các artifact và KTX-Software local đều được Git ignore.

## Lệnh

```powershell
npm run ktx2:representative
npm run ktx2:build
npm run ktx2:benchmark
npm run ktx2:preview
npm run ktx2:lan
```

`ktx2:lan` in URL WebP và KTX2 riêng cho thiết bị cùng Wi-Fi. Server chỉ cho phép trang prototype, hai GLB A/B, report, model-viewer local và Basis transcoder local; những file khác trả về 404.

## Cấu hình thử nghiệm

- WebP: production baseline, quality 82, effort 4, texture tối đa 2048 px.
- KTX2: UASTC quality level 2, Zstd 18, không RDO, có mipmaps.
- KTX-Software 4.4.2; glTF Transform 4.4.1; model-viewer 4.0.0.
- Không thay geometry, triangle, primitive, material assignment, normal, UV hoặc transform giữa A/B.

Artifact sinh ra nằm trong `artifact/` và không được commit. Kết quả định lượng nằm ở `artifact/full-report.json`, `artifact/representative/report.json` và `artifact/runtime/report.json`.

## Giới hạn đã biết

- Browser không cung cấp số GPU memory chính xác; report chỉ ước lượng theo block allocation.
- Chrome headless báo model visible và xác nhận định dạng GPU, nhưng API screenshot chỉ thu được nền WebGL phẳng trên máy thử. Vì vậy so sánh pixel toàn viewer bị đánh dấu không hợp lệ; cần review trực tiếp trên Chrome/Tab S9.
- GLB rất lớn không được Chrome cache lại trong lượt repeat; chỉ Basis transcoder có cache hit. Không gọi lượt repeat là warm-cache nếu `transferBytes` của GLB vẫn lớn hơn 0.
- Một JPEG CMYK 788×788 không được KTX-Software chuyển đổi, nên còn ở RGBA8 runtime; 811 texture còn lại dùng KTX2.
