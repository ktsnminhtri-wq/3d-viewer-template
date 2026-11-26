# Product Shell MVP — tài khoản và ownership

Closeout update 2026-10-03: người dùng đã xác nhận local login/cross-browser. Production rollout đang chờ Clerk Production setup và Cloudflare permission; xem [closeout checkpoint](AUTH_PRODUCTION_CLOSEOUT.md). Không coi Development login là production E2E PASS.

Trạng thái cập nhật 2026-10-03: implementation local, chưa deploy. Clerk development instance đã được cấu hình bằng publishable key và PEM public key người dùng cung cấp; PEM khớp JWKS của issuer. Migration 0004 đã apply vào D1 local. API/preview local đang phục vụ; health 200, signed-out listing 401, Clerk JS/UI tải HTTP 200. Chưa xác nhận người dùng đăng nhập thật, Galaxy Tab S9 hoặc E2E production. `.env` giữ bindings local; `cloud-config.js` trỏ localhost:8787. Build production tiếp tục dùng API URL riêng.

## Kiến trúc và lựa chọn

Clerk quản lý đăng nhập, đăng xuất, tài khoản và phiên duy trì qua browser reload. Dùng email verification code/passwordless (cấu hình trong Clerk Dashboard); OAuth có thể bật trong provider sau nhưng không cần cho MVP. Không tự lưu password, refresh token hoặc tự viết crypto xác minh JWT.

Dashboard HTML/JS tải ClerkJS 6 + Clerk UI 1 theo JavaScript quickstart. `cloud-auth.js` là adapter riêng của shell, chỉ `cloud.html` tải. Trước khi mở dashboard, adapter yêu cầu API xác nhận phiên qua `GET /api/auth/session`. Mỗi private request lấy session token mới từ SDK, gửi Authorization Bearer; token không được app ghi vào localStorage hoặc URL. Clerk chịu trách nhiệm persistence/refresh. Đăng xuất xóa giao diện và dữ liệu project trong memory ngay; response cũ không được render sau khi phiên thay đổi.

Worker dùng `@clerk/backend` để xác minh chữ ký và thời gian JWT bằng PEM public key của đúng instance. Sau đó kiểm tra issuer chính xác, `azp` thuộc explicit allowlist, Origin khớp `azp` nếu có, subject `user_`, session `sess_`, và từ chối pending session. Không chấp nhận worker credential như user token. Offline verification không gọi provider để thu hồi phiên tức thì: token đã phát hành có thể sống đến expiry ngắn của Clerk. Khi rotate signing key, cập nhật PEM để tránh fail closed ngoài ý muốn.

Nguồn: [Clerk JavaScript quickstart](https://clerk.com/docs/js-frontend/getting-started/quickstart), [manual JWT verification](https://clerk.com/docs/guides/sessions/manual-jwt-verification), [session tokens](https://clerk.com/docs/guides/sessions/session-tokens).

## D1 và API

Migration `cloudflare/migrations/0004_account_ownership.sql` tạo:

- `users(id, provider, provider_subject, created_at)`; ID nội bộ là `issuer|subject`, tách identity giữa Clerk development/production instances.
- `projects.owner_user_id`, nullable, foreign key tới users.
- Index `(owner_user_id, updated_at DESC)`.

Migration additive, không rebuild/xóa project, job, token hash hoặc artifact pointer. User được upsert từ verified identity; không lưu provider tokens/email trong D1. ID có issuer namespace nên phải dùng cùng Clerk instance nếu muốn cùng project; chuyển instance cần migration riêng, không tự suy theo email.

| Endpoint | Quyền |
| --- | --- |
| GET `/api/auth/session` | Session hợp lệ, trả subject cho chính người gọi |
| GET `/api/projects` | Session; chỉ project owned bởi user hiện tại |
| POST `/api/projects` | Session; server tự gán owner, bỏ qua client owner field |
| GET `/api/projects/:id/manage` | Chỉ authenticated owner |
| POST `/api/projects/:id/uploads`, `/queue` | Owned project: authenticated owner; unclaimed legacy: capability token cũ |
| POST `/api/projects/:id/claim` | Session + valid legacy token khi chưa có owner |
| POST `/api/projects/list` | Session bắt buộc; migration discovery bằng legacy token, không trả project owned bởi người khác |
| GET `/api/projects/:id` | Public; chỉ project ID/name, ready và current READY job ID |
| GET `/api/projects/:id/model`, `/metadata.json`, `/thumbnail/:job` | Public current READY artifact |
| `/api/worker/*` | Server worker credential hiện có, độc lập browser login |

R2 bucket vẫn private. Source chỉ truy cập bằng signed capability URL ở upload/processing flow; không có public source route. Public metadata được allowlist schema/validation/bounds/counts/texture metrics, giữ camera framing và quality signals, loại source identity/path/warnings và các field không dành cho viewer. Không đưa owner/email/edit token/worker credential vào public response. Các test-model capability routes riêng có sẵn được giữ nguyên trong sprint này.

Model READY hiện tại và thumbnail chỉ đổi khi processing hoàn thành READY. FAILED update chỉ status; current READY pointer vẫn nguyên. Auth không tham gia renderer, camera, sketch, optimizer hoặc local processing worker.

## Legacy claim và localStorage

Dashboard đọc `model-cloud-projects:v1` và `cloud-project-token:<id>` chỉ cho migration panel “Dự án cũ trên trình duyệt này”. Người đăng nhập chọn “Chuyển vào tài khoản này”; API kiểm tra token hash rồi compare-and-set `owner_user_id IS NULL`. Hai tài khoản claim đồng thời chỉ một tài khoản thắng. Claim lặp lại bởi cùng owner là idempotent; token không thể đổi owner đã có. Browser không có token không thể claim.

Project chưa claim vẫn giữ capability edit cũ để không orphan dữ liệu. Project đã claim bắt buộc verified owner, token cũ không cho phép edit nữa. Không xóa token/catalog cũ; new projects không tạo token cho browser. Normal listing dùng GET /api/projects hoàn toàn từ D1, không cần localStorage. Panel migration xử lý tối đa 100 entry mỗi request; dữ liệu lớn hơn vẫn giữ lại và tiếp tục xử lý sau khi danh sách đã owned được lọc.

Public share `view.html?project=<id>` giữ nguyên và không tải auth SDK. Nó chuyển đến viewer container với URL artifact READY; khách không nhận edit capability. Dashboard project detail dùng /manage, yêu cầu owner. Chưa thêm private-share/revoke link UI trong sprint này.

## Setup Clerk và Cloudflare

1. Tạo Clerk application. Chọn email verification code/passwordless; bật personal accounts, không cần organizations/teams. Cho phép sign-up tối thiểu trong provider để người mới có thể tạo tài khoản.
2. Development: dùng development instance cho localhost. Production: tạo production instance cho `app.tri-labs.com`, hoàn thành DNS/domain verification theo Clerk Dashboard. Dùng đúng domain/redirect destinations cho dashboard, ví dụ `https://app.tri-labs.com/` hoặc `/cloud.html`; cho phép sign-in/sign-up trở lại URL dashboard. Không dùng development key cho production.
3. Lấy publishable key `pk_test_…`/`pk_live_…`, Frontend API issuer URL chính xác, và JWT PEM public key. Đây là public verification key, không phải Clerk secret/service key. Không cần `sk_…` trong implementation này.
4. Frontend local: sửa public `cloud-config.js` với `apiBaseUrl: "http://localhost:8787"`, `viewerPath: "./"`, `clerkPublishableKey: "pk_test_…"`. Production build lấy public key từ environment `CLERK_PUBLISHABLE_KEY`; key không được lấy từ query string.
5. Worker bindings: `CLERK_ISSUER` (không tự thêm trailing slash), `CLERK_AUTHORIZED_PARTIES` (explicit comma-separated frontend origins), `CLERK_JWT_KEY` (PEM, chấp nhận multiline hoặc literal `\n`). Local điền vào ignored `.env` theo `.env.example`. Production dùng `wrangler secret put CLERK_JWT_KEY`, `wrangler secret put CLERK_ISSUER`, `wrangler secret put CLERK_AUTHORIZED_PARTIES`, nhập giá trị tại prompt; không đưa vào tài liệu/log/public JS. PEM là public key nhưng giữ ở binding server để tránh config drift.
6. Backup D1 trước rollout. Apply migrations **trước** API deployment, theo thứ tự 0001–0004; phải có migration thumbnail 0003 hiện đang untracked của baseline. Không thay current artifact. Production migration chỉ thực hiện khi có yêu cầu rollout.
7. Sau setup/rollout được yêu cầu: deploy API, build frontend với đúng publishable key rồi deploy frontend. Chưa chạy bất kỳ remote migration hoặc deploy nào trong sprint local này.

Required bindings hiện có (DB, MODELS, R2 credentials, CLOUD_WORKER_TOKEN, ALLOWED_ORIGINS) tiếp tục giữ nguyên. `CLERK_AUTHORIZED_PARTIES` tách khỏi DEV_MODE: không wildcard và không cho phép tự động arbitrary LAN origin. Token từ origin mới sẽ bị từ chối cho tới khi origin được cấu hình đúng trong Clerk và server allowlist.

## Local development

Node >=22.13 để chạy SQLite integration test. Chrome cần cho browser smoke test; `THUMBNAIL_BROWSER_PATH` có thể trỏ Chrome/Edge executable khác.

```powershell
npm ci --cache .wrangler/npm-cache
npm run cloud:migrate:local
npm run cloud:dev
# Terminal khác; preview chỉ serve dist/current validated, không republish.
npm run preview
# Mở http://localhost:8000/cloud.html
```

`cloud:dev` dùng ignored `.env`; DEV_MODE chỉ dành local. Production phải để false/unset. `cloud-config.js` cần local API base; dashboard không còn chấp nhận `?api=` để tránh đưa Bearer token sang một host trong link độc hại. Public share dùng public route/config như trước.

```powershell
npm run test:cloud-ownership
npm run test:cloud-shell
# Build only, không deploy; publishable key là cấu hình công khai.
$env:CLERK_PUBLISHABLE_KEY = 'pk_test_…'
npm run cloud:build-frontend
# Dry-run chỉ tạo bundle ở ignored .wrangler, không upload.
$env:WRANGLER_LOG_PATH = 'D:\3d-viewer-template\.wrangler\logs'
node node_modules/wrangler/bin/wrangler.js deploy --dry-run --outdir .wrangler/auth-dry-run
```

Build khi chưa có publishable key vẫn thành công để inspect bundle, dashboard hiển thị cấu hình auth còn thiếu và không mở private UI. Không triển khai bundle này trước setup.

## Test evidence và E2E còn cần

`cloud-ownership.test.mjs`: JWT RS256 ký thật bằng key test tạm trong memory, xác minh qua Clerk SDK thật; SQLite chạy migration SQL thật, R2 dùng in-memory adapter. Bao gồm signed-out deny, signature/expiry/issuer/party reject, spoofed owner ignored, second session discovery không localStorage, user isolation, claim/token/race, signed upload + queue + worker READY, public response allowlist, FAILED replacement giữ model/thumbnail READY. Các upload fixture là bytes test cho API flow, không phải benchmark optimizer/render GLB trên thiết bị thật.

`cloud-shell-browser.test.mjs`: headless Chrome với auth/API fixtures để kiểm tra loading/signed-out/signed-in/error/sign-out, project detail, response đến sau logout, và horizontal overflow ở desktop/tablet/mobile. Không coi đây là đăng nhập Clerk thật. Report/PNG trong ignored `.wrangler/auth-ui/`.

Kết quả local ngày 2026-10-02: 12 tests API/auth PASS (9 integration + 3 adapter), có kiểm tra READY project/job/token/artifact pointers tồn tại trước migration vẫn nguyên vẹn; browser fixture smoke PASS ở 1280×800, 800×1280, 360×800; frontend build PASS; Wrangler API bundle dry-run PASS; `npm audit --omit=dev` báo 0 vulnerabilities. Chrome headless cần chạy ngoài restricted filesystem sandbox trong môi trường Codex này; test không dùng tài khoản browser hiện có. Không chạy npm audit fix trên dependency dev baseline.

E2E bắt buộc sau provider setup:

1. Browser A đăng nhập account A, tạo project, upload GLB nhỏ thật, chạy processing worker đến READY; kiểm tra thumbnail/viewer.
2. Incognito/browser B hoặc S9 đăng nhập cùng account A, không copy localStorage: project tự xuất hiện, mở viewer, thay GLB lớn thật. Reload, sign out rồi sign in lại và xác nhận persistence.
3. Account B: danh sách không có project A; thử trực tiếp /manage, /uploads, /queue đều 403. Public share ở signed-out browser vẫn render đúng, không edit controls.
4. Browser cũ có legacy edit token: claim account A thành công. Browser không có token và account B không claim được. Đăng nhập A trên thiết bị khác thấy project vừa claim.
5. Tạo replacement FAILED: current model/thumbnail READY cũ vẫn dùng được. Kiểm tra mobile/tablet layout và trạng thái processing.

Kết quả thật chưa có; không đánh dấu sprint production-complete trước khi chạy các bước trên.

## Scope và Git

Không thay viewer core/camera/sketch/guide/occlusion, model/texture pipeline hoặc processing worker. Preview server chỉ thêm shell auth JS vào allowlist/watch list. Không sửa source GLB hay dist/current.

Sprint files: `cloud-auth.js`, `cloud-app.js`, `cloud.html`, `cloud.css`, `cloud-config.js`, `cloudflare/auth.mjs`, `cloudflare/worker.mjs`, migration 0004, `scripts/build-cloud-frontend.mjs`, `scripts/preview-server.mjs`, ba test scripts (ownership, auth adapter, browser shell), `.env.example`, `package.json`, `package-lock.json`, README, PROJECT_HANDOFF_CURRENT và tài liệu này. Nhiều file đã modified từ baseline; phải review từng hunk trước checkpoint. Không stage/commit/push, remote migrate hoặc deploy trong sprint local này.

Một sprint kế tiếp đề xuất: Public Share Control MVP (owner bật/tắt chia sẻ). Thực hiện sau khi auth setup và E2E thật PASS; không bắt đầu UI redesign hoặc tooling kiến trúc nâng cao lúc này.
