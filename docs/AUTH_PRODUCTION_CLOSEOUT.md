# Auth production closeout — checkpoint 2026-10-03

## Production rollout update 2026-10-03 11:00 Asia/Saigon

This update supersedes the blocked pre-deploy checkpoint below. Sprint remains **OPEN**, pending real production account/device E2E. No commit, push, staging or arbitrary legacy claim.

- Clerk Production: `pk_live`, issuer `https://clerk.tri-labs.com`; RSA public PEM matches production JWKS. Clerk sign-in modal “Sign in to Tri App” rendered on app.tri-labs.com. An actual successful account session is not yet confirmed.
- D1 export saved privately in ignored `.wrangler/auth-closeout/d1-before.sql`. Migration 0004 applied successfully after confirming 0001–0003. Before/after full-row comparison: **5 projects, 7 jobs preserved**, all existing fields including edit token hashes and READY artifact/thumbnail pointers unchanged; every legacy owner remains NULL.
- Downloaded live Worker through Wrangler direct from-dash. Thumbnail, published artifact validation and test-model routes already existed; bundle diff contains auth/ownership/public sanitization and optional JSON parser fix.
- API deployed version `8c52bc4e-015d-4924-8aa6-d2c50bf9e674`. Frontend deployed version `070af53b-8875-495a-bbef-4698895b675b`.
- Required bindings stored as Worker secret_text: `CLERK_JWT_KEY` (PUBLIC PEM), `CLERK_ISSUER`, `CLERK_AUTHORIZED_PARTIES=https://app.tri-labs.com`. Existing `CLOUD_WORKER_TOKEN`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` retained. No Clerk secret key. Local development `.env` left intact.
- Live health 200; signed-out GET/POST projects, auth/session, POST legacy list return 401. Three existing READY projects retain signed-out public project/model/metadata access; metadata allowlist checked. Model delivery was checked, actual browser rendering remains manual.
- All **12 live viewer/share assets byte-identical** to pre-deploy snapshot; no local camera changes or camera-framing helper shipped. No GLB files packaged.
- Auth/API tests 12/12 PASS. Prior desktop/tablet/mobile fixture smoke PASS. Production bundle security scan 24 files against 3 local credentials: zero findings. Public PEM is not a private key. R2 public dev URL disabled and custom domain list empty.
- Different-account isolation, atomic legacy claim/race and failed replacement preservation PASS in integration tests; production account tests pending. No production job deliberately failed and no production project claimed for testing.

### Remaining manual production E2E

1. In browser A open https://app.tri-labs.com, sign in (Production users are separate from Development), confirm My Projects and identity. Create a designated `Auth E2E` project, upload a small disposable GLB, start the processing worker if offline, wait READY, open viewer and copy public share URL.
2. In browser B/incognito sign into the SAME account. Verify the project appears without copying localStorage, open it and verify owner upload/queue operations on this test project.
3. In signed-out incognito open the copied public share URL. Verify rendering, read-only controls, no login requirement or owner/email/edit-token/source-path exposure.
4. With a second account verify test project absent from My Projects and private manage/upload/queue denied. Never send session tokens/passwords/OTPs in chat.
5. Claim only a specifically designated legacy test project from its original browser holding the old edit token. Confirm claim succeeds once; another account without token cannot claim. No arbitrary production project should be used.
6. After desktop passes, Galaxy Tab S9: open app.tri-labs.com, sign into same account, verify My Projects, open the test project, open public share signed out, sign out/back in and verify rediscovery. This is auth cross-device validation, not pending camera S9 review.

Machine evidence is ignored under `.wrangler/auth-closeout/`: D1 before/after, production-checks.json, secret-scan-production.json, live baseline and git-status.txt. Exact auth staging/review set and unrelated files are listed below. All remain unstaged. Next sprint recommendation remains Public Share Control MVP **after** these checks close auth; not started.

Sprint **chưa CLOSED**. Không remote migrate, ghi Worker secrets, deploy API/frontend, claim project production, commit hoặc push trong lượt closeout này.

## Quyết định môi trường và blockers

Người dùng xác nhận login local và same-account local/cross-browser đã hoạt động. Cấu hình hiện có là Clerk Development (`pk_test_…`, issuer `helped-humpback-5889.clerk.accounts.dev`), local authorized parties chỉ localhost/127.0.0.1:8000. Không đưa bộ khóa này vào app.tri-labs.com như production auth.

Development có thể dùng cho một **preview/test environment tách biệt**, nhưng đó không phải production E2E để đóng sprint. Development và Production có kiến trúc phiên/identity riêng; user ID của test account không tự chuyển qua Production. Với app.tri-labs.com, quyết định rollout là **B: cần Clerk Production instance + pk_live trước final rollout**. Không tạo user/claim production bằng development identity rồi phải di chuyển ownership sau.

Nguồn chính thức: [Clerk environments](https://clerk.com/docs/guides/development/managing-environments), [production setup](https://clerk.com/docs/guides/development/deployment/production).

Blockers:

1. Người dùng chưa tạo Clerk Production instance. Cần publishable key pk_live, issuer, PEM public key Production và domain/certificate verification thành công.
2. Read-only production D1 query bị Cloudflare từ chối với code **7403**: account cấu hình không hợp lệ hoặc credential hiện tại không được cấp quyền dịch vụ. Account ID cấu hình `ad69504262e11d41f57a6fba4d86e854`, D1 `ff06c970-bfb3-4f4f-98b4-c13e63e9abec`. Chưa đọc được schema/counts/READY pointers, nên không thể chứng minh migration preservation trên production hoặc chạy migration an toàn.
3. Generic frontend build lấy viewer local có camera fix chưa deploy. Đã phát hiện và chuẩn bị review artifact giữ viewer live; khi có khóa Production phải làm lại đúng quy trình preservation trước deploy.
4. Worker source có thay đổi baseline thumbnail/validation/test-model route ngoài auth. Chưa truy xuất active Worker source vì Cloudflare permission blocker; phải xác nhận các hunk baseline đã deployed hoặc tách khỏi bản release trước API deploy. Wrangler dry-run không chứng minh deployed baseline giống local.

## Các kiểm tra đã hoàn tất

| Kiểm tra | Kết quả |
| --- | --- |
| Syntax 11 auth/API/build/preview/test files | PASS |
| Auth/API suite | 12/12 PASS; JWT thực + SQLite migration thực + auth adapter tests |
| Same identity, hai session không localStorage | PASS integration; local cross-browser được người dùng xác nhận |
| Different user manage/upload/queue/list isolation | PASS integration; production pending |
| Legacy claim/token/race | PASS integration; production designated fixture pending |
| FAILED replacement giữ READY model/thumbnail | PASS integration; production pending |
| Frontend build | PASS; dùng development key chỉ để kiểm tra build |
| API Wrangler dry-run | PASS, khoảng 92 KiB, chưa upload |
| Frontend Wrangler dry-run | PASS, chưa upload |
| Runtime dependency audit | 0 vulnerabilities (`npm audit --omit=dev`) |
| Secret scan source + frontend + Worker bundle | 35 files; đối chiếu 3 secret values local không in giá trị; 0 findings |
| Production health | GET /api/health HTTP 200 |
| Current production GET /api/projects signed-out | HTTP 404; auth release chưa deployed, chưa đạt expected 401 |
| Production D1 pre-state | BLOCKED: Cloudflare 7403, không mutate |
| R2 public access configuration | Chưa xác minh lại qua control plane vì permission blocker; binding vẫn private-bucket architecture |
| Real production login/upload/READY/share/S9 | Chưa chạy |

Các test payload upload integration là fixture bytes, không phải production GLB render. Public viewer, metadata và thất bại replacement được kiểm tra ở API fixture layer; không tuyên bố đã render model production trong incognito.

## Viewer preservation và release artifact

Đọc tài sản đang deployed từ app.tri-labs.com, lưu snapshot và SHA-256 trong ignored `.wrangler/auth-closeout/production-baseline/` và `live-asset-audit.json`.

So sánh thấy chỉ `app.js` và `instancing-camera.js` local khác live trong viewer asset set; `camera-framing.js` trả 404 trên live. Các asset viewer/share còn lại khớp local. Đã overwrite **chỉ artifact `dist/cloud-pages`**, giữ chính xác 12 asset đang live:

```text
viewer.html
styles.css
app.js
instancing-camera.js
viewer-quality.js
sketch.css
sketch-controller.js
sketch-spatial-model.js
lighting-config.json
view.html
view-project.js
assets/spruit-sunrise-1k-hdr.jpg
```

Đã loại `camera-framing.js` local khỏi artifact release. Source viewer/camera và dist/current không sửa. `viewer-preservation.json` xác nhận 12 file byte-identical live. Bundle này **NOT DEPLOYABLE** vì config auth vẫn pk_test, dùng làm review checkpoint.

Khi tiếp tục: build với key Production đúng, rồi bảo toàn asset live và xác minh hash trước deploy trực tiếp prepared artifact. **Không gọi `npm run cloud:deploy-frontend` trên artifact đã preserve**, vì script đó build lại và đưa camera local vào. Không coi `npm run cloud:build-frontend` thường là auth-only release trong working tree hiện tại.

## Hướng dẫn tạo Clerk Production

1. Trong app hiện tại tại Clerk Dashboard, mở dropdown Development ở đầu trang → **Create production instance**.
2. Chọn clone development settings. Kiểm tra email/passwordless sign-in và sign-up; không thêm organizations/billing. OAuth chỉ dùng khi tự cấu hình production provider credentials; không dựa shared dev credentials.
3. Cấu hình app/home domain phục vụ `https://app.tri-labs.com`. Mở **Domains**, copy đúng name/target của các DNS record Clerk cung cấp, không đoán record.
4. Trong Cloudflare DNS của tri-labs.com, thêm các record đó. CNAME phục vụ Clerk đặt **DNS only** theo hướng dẫn Clerk; không thay record phục vụ app.tri-labs.com hiện có.
5. Quay lại Clerk, verify DNS. Hoàn thành các yêu cầu dashboard và **Deploy certificates**. Kiểm tra Frontend API endpoint hoạt động HTTPS.
6. Trong **Production → API keys**, lấy `pk_live_…` và **Show JWT public key → PEM Public Key**. Lấy issuer/Frontend API từ **Domains** hoặc suy từ publishable key, sau đó đối chiếu JWKS.
7. Cung cấp ba giá trị công khai: publishable key, issuer URL, PEM PUBLIC KEY. Không gửi sk_live/private key; implementation không cần CLERK_SECRET_KEY.

Development `.env`/local config giữ nguyên để local test. Production cần cấu hình riêng, không sửa dev instance thành giả production.

## Cloudflare quyền truy cập còn cần

Đăng nhập CLI bằng tài khoản có quyền account cấu hình, ví dụ chạy trong terminal của người dùng:

```powershell
node node_modules/wrangler/bin/wrangler.js login
node node_modules/wrangler/bin/wrangler.js whoami
```

Nếu dùng API token, lưu qua môi trường local/credential store, không gửi vào chat hoặc commit. Token cần quyền D1 để query/migrate, Workers Scripts để deploy/bindings, và quyền liên quan Workers Routes/custom domain để deploy frontend theo cấu hình. Không dùng R2 S3 key làm Cloudflare management API token. Nếu account ID cấu hình sai, xác minh account sở hữu DB/Workers trước khi sửa config; không chuyển sang account/database khác để né lỗi.

## Kế hoạch rollout sau khi blockers được giải quyết

1. Xác minh Production pk_live/issuer/public PEM khớp JWKS; authorized origin `https://app.tri-labs.com`, DEV_MODE false/unset.
2. Xác minh active Worker source/versions và dependencies; tạo bản release chỉ auth + baseline production.
3. Export backup D1 production vào ignored local directory. Snapshot có thứ tự deterministic của project IDs, legacy token hashes, current READY job IDs, job artifact/metadata/thumbnail pointers và counts; không in thông tin nhạy cảm.
4. Kiểm tra migration history/schema để xác nhận 0001–0003 đã có. Apply **0004 additive**; nếu migration tracking khác schema, xử lý riêng, không blindly replay ALTER TABLE cũ.
5. Đối chiếu lại snapshot: giữ projects/jobs/hash/pointers, owner của legacy vẫn NULL. Không claim/assign bất kỳ project production hiện có nào tự động.
6. Worker auth bindings: `CLERK_ISSUER` = issuer Production; `CLERK_AUTHORIZED_PARTIES` = `https://app.tri-labs.com`; `CLERK_JWT_KEY` = PEM public verification key. Frontend build `CLERK_PUBLISHABLE_KEY` = pk_live. Không thêm CLERK_SECRET_KEY. Giữ DB/MODELS/R2 signing/worker credential hiện có.
7. Deploy auth API; health 200, private session/list/create signed-out 401, public READY routes vẫn đúng. Deploy frontend artifact đã giữ viewer live. Scan bundles và kiểm tra thiếu-token trước authenticated E2E.
8. Chạy production E2E/manual steps bên dưới. Không đóng sprint chỉ vì deployment successful.

## Manual production E2E

Sau deploy, browser A mở app.tri-labs.com, đăng ký/đăng nhập account **Production**. Tạo project rõ tên test, upload GLB nhỏ; local processing worker dùng server credential production để xử lý đến READY. Mở viewer và copy public share URL.

Browser B/incognito đăng nhập cùng account, không copy localStorage: project tự hiện, mở project/viewer và xác nhận owner operations. Sign out/reload/sign in lại. Account B riêng không thấy project A; trực tiếp /manage, /uploads, /queue trả 403. Nếu chưa có account B, ghi pending, không suy fixture PASS thành production PASS.

Public share mở trong signed-out incognito phải render GLB không login, không management controls; kiểm tra public state/metadata không chứa owner email, identity, token, source key/path. Dùng **designated safe pre-auth test project** có token thật để kiểm tra claim; không claim project production bất kỳ. Không có token thì claim 403; sau claim cùng account ở browser khác thấy project. Race safety đã covered integration.

Failed replacement chỉ dùng designated test project/job, không làm hỏng user data: model/thumbnail READY cũ giữ nguyên khi job mới FAILED. Không bật processing worker không kiểm soát khi kiểm tra fixture lỗi.

Galaxy Tab S9 sau desktop PASS:

1. Mở `https://app.tri-labs.com`, đăng nhập cùng Production account.
2. Kiểm tra My Projects tự hiện đúng test project.
3. Mở project, viewer và thao tác quản lý hợp lệ của owner.
4. Mở public share ở tab/browser signed-out; model render không login.
5. Sign out/sign in lại, kiểm tra danh sách project và phiên sau reload.

Đây là auth/device check; không thay thế review camera fix local còn pending.

## Git: files thuộc auth và staging đề xuất

**Không có staged files/commit/push trong closeout.** Main ahead origin/main 1 commit có sẵn từ baseline. Các file modified từ trước chứa hunk không thuộc auth; đề xuất stage từng hunk sau approval, không whole working tree.

Auth-owned files / recommended review set:

```text
.env.example
README.md
PROJECT_HANDOFF_CURRENT.md
docs/PRODUCT_SHELL_AUTH.md
docs/AUTH_PRODUCTION_CLOSEOUT.md
cloud.html
cloud.css
cloud-app.js
cloud-auth.js
cloud-config.js
cloudflare/auth.mjs
cloudflare/worker.mjs
cloudflare/migrations/0004_account_ownership.sql
package.json
package-lock.json
scripts/build-cloud-frontend.mjs
scripts/preview-server.mjs
scripts/cloud-auth.test.mjs
scripts/cloud-ownership.test.mjs
scripts/cloud-shell-browser.test.mjs
```

Trong cloud-config.js, localhost/dev key là cấu hình local, không nhầm thành production release config. Build script chỉ stage auth-related hunk; thêm camera-framing vào generic build là baseline camera work, không thuộc rollout auth. Preview script chỉ stage cloud-auth allowlist/watch hunk. Worker/dashboard/package files có baseline thumbnail/publisher changes cần hunk review.

Shared prerequisites phải review riêng: `scripts/published-artifact-validation.mjs` (Worker import cần file này), `cloudflare/migrations/0003_job_thumbnails.sql` (schema dependency, phải đối chiếu production trước migration). Không tự gộp toàn bộ publisher/camera sprint. Auth test đã bỏ import camera-framing local để auth test suite không buộc stage camera fix.

Các thay đổi working-tree ngoài auth, giữ nguyên:

```text
.gitignore
app.js
instancing-camera.js
dist/current/model.glb
dist/current/metadata.json
scripts/cloud-worker.mjs
scripts/deploy-current-model.mjs
scripts/deploy-model.mjs
scripts/glb-utils.mjs
scripts/one-click-workflow.mjs
scripts/optimize-model.mjs
scripts/publisher-complexity.mjs
scripts/publisher-core.mjs
scripts/publisher-profile.mjs
scripts/test-model.mjs
scripts/validate-model.mjs
UPLOAD_TEST_MODEL_R2.bat
camera-debug.js
camera-framing.js
experimental/
reports/
scripts/build-large-model-prototype.mjs
scripts/camera-audit-bounds.mjs
scripts/camera-audit-browser.mjs
scripts/camera-audit-control.mjs
scripts/camera-audit-server.mjs
scripts/camera-audit-support.mjs
scripts/camera-framing.test.mjs
scripts/camera-regression-fixtures.mjs
scripts/experimental-large-model-server.mjs
scripts/generate-thumbnail.mjs
scripts/ktx2-prototype-server.mjs
scripts/ktx2-prototype.mjs
scripts/ktx2-runtime-benchmark.mjs
scripts/published-artifact-validation.test.mjs
scripts/test-r2-viewer.mjs
scripts/texture-memory.mjs
scripts/upload-test-model-r2.mjs
scripts/upload-test-model-r2.test.mjs
```

Ignored env/PEM/Clerk config, `.wrangler/auth-closeout/*` snapshots/reports/bundles không stage. Evidence hiện có local: current-health.json, live-asset-audit.json, secret-scan.json, viewer-preservation.json và Worker dry-run bundle. Chưa có D1 before/after snapshot vì remote read bị từ chối.

Một sprint sau khi closeout thật PASS: **Public Share Control MVP**. Chưa bắt đầu sprint đó hoặc feature/UI/viewer work nào.
