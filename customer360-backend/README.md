# Customer 360 backend

## Chạy PostgreSQL và API bằng Docker Compose

Từ thư mục `customer360-backend`:

```powershell
Copy-Item .env.example .env
docker compose up --build -d
docker compose ps
```

Compose khởi chạy PostgreSQL, Redis và API. API đợi PostgreSQL sẵn sàng, chạy
`python -m app.migrate`, sau đó mới khởi động. Migration nhận diện schema legacy
Customer360 đầy đủ nhưng chưa có `alembic_version`, ghi nhận revision nền `0001`
rồi chỉ áp dụng migration bổ sung; các mapping Crosswalk hiện có được giữ nguyên.
`.env.example` bật seed dữ liệu
demo chỉ cho môi trường development.

Kiểm tra kết nối:

```powershell
Invoke-RestMethod http://localhost:8000/health
Invoke-RestMethod http://localhost:8000/health/db
docker compose exec api alembic current
```

Swagger UI: <http://localhost:8000/docs>.

## Đăng nhập development

Khi `SEED_DEMO_DATA=true` và `APP_ENV=development`, API tạo các tài khoản demo
với mật khẩu được hash trước khi lưu:

| Vai trò | Email | Mật khẩu |
| --- | --- | --- |
| SALES | `sales@songnhat.com.vn` | `SecurePass123!` |
| ADMIN | `admin@songnhat.com.vn` | `AdminPass123!` |
| SERVICE | `service@songnhat.com.vn` | `ServicePass123!` |
| REVIEWER | `reviewer@songnhat.com.vn` | `ReviewerPass123!` |

Đăng nhập tại `POST /api/v1/auth/login`, rồi dùng `access_token` làm Bearer
token ở Swagger **Authorize**. Dữ liệu demo chỉ dành cho local development.

## Chạy backend trực tiếp trên máy

Khởi động PostgreSQL trước bằng `docker compose up -d postgres redis`. Trong
PowerShell, từ thư mục backend:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
$env:DATABASE_URL = "postgresql+psycopg://customer360:local-dev-only@localhost:5432/customer360"
$env:SEED_DEMO_DATA = "true"
python -m app.migrate
python -m uvicorn app.main:app --reload --port 8000
```

You can also start the development server with `python run.py` from this directory after applying the migration.

`DATABASE_URL` có ưu tiên cao nhất. Có thể thay bằng `POSTGRES_HOST`,
`POSTGRES_PORT`, `POSTGRES_DB`, `POSTGRES_USER` và `POSTGRES_PASSWORD`. Với
Compose, host database là `postgres`; khi chạy trực tiếp trên máy, host là
`localhost`.

## Cấu hình production

Đặt `APP_ENV=production`, `DATABASE_URL` (hoặc các biến `POSTGRES_*`) và
`JWT_SECRET_KEY` riêng, tối thiểu 32 ký tự, qua secret manager của môi trường
triển khai. Không dùng giá trị trong `.env.example`. Production không được bật
`SEED_DEMO_DATA`. Chạy `python -m app.migrate` như một bước triển khai trước khi
khởi động API.

## Migration

Alembic là cơ chế duy nhất tạo và cập nhật schema; backend không gọi
`metadata.create_all()` khi khởi động. Lệnh kiểm tra và áp dụng:

```powershell
python -m alembic current
python -m app.migrate
```

Migration schema nằm trong `alembic/versions`. Khi đổi schema, tạo và review
revision trước khi áp dụng. Không chạy migration autogenerate cho đến khi
metadata của toàn bộ bảng nghiệp vụ được đồng bộ; metadata ORM hiện mới khai
báo một phần schema. Với DB legacy, dùng wrapper `python -m app.migrate`; không
chạy `alembic stamp head` thủ công.

### Migration 0007 và kiểm thử fact extraction

Migration 0007 thêm `normalized_value`, khóa ngoại ghép để `account_id` của
fact phải khớp run, cùng trigger giữ nguyên `value`/`evidence_quote` và lịch sử
review chỉ-ghi-thêm. Chỉ chạy ví dụ dưới đây với PostgreSQL local dành riêng
cho kiểm thử; không đặt URL của database dùng chung hoặc Supabase.

Tạo PostgreSQL disposable riêng (Docker cần đang chạy):

```powershell
docker run --detach --name customer360-fact-schema-test `
  --env POSTGRES_DB=customer360_fact_test `
  --env POSTGRES_USER=c360_test `
  --env POSTGRES_PASSWORD=fact-test-local-only `
  --publish 55432:5432 postgres:16-alpine
```

Từ thư mục `customer360-backend`, áp dụng và kiểm tra migration; lệnh rollback
đưa schema về 0006, lệnh upgrade tiếp theo áp dụng lại 0007:

```powershell
$env:DATABASE_URL = "postgresql+psycopg://c360_test:fact-test-local-only@localhost:55432/customer360_fact_test"
python -m alembic upgrade head
python -m alembic current
python -m alembic downgrade 0006
python -m alembic upgrade head
python -m alembic current
```

Test tích hợp yêu cầu URL trên cùng database local riêng và cờ xác nhận reset;
test sẽ xóa schema `public` của database riêng, upgrade từ đầu, thử các giới
hạn dữ liệu, sau đó downgrade về 0006 và upgrade lại 0007. Không chạy với dữ
liệu cần giữ lại.

```powershell
$env:FACT_SCHEMA_TEST_DATABASE_URL = $env:DATABASE_URL
$env:FACT_SCHEMA_TEST_ALLOW_RESET = "YES"
python -m pytest tests/test_fact_schema.py -q
docker stop customer360-fact-schema-test
```

## Authentication và phân quyền

- Đăng nhập truy vấn user trong PostgreSQL, kiểm tra hash bcrypt hoặc Argon2 và
  trả JWT có thời hạn.
- API được bảo vệ dùng `Authorization: Bearer <token>`. Token sai, hết hạn,
  user không tồn tại hoặc user bị vô hiệu hóa nhận HTTP 401.
- API chỉ dành cho admin kiểm tra role từ user hiện tại trong database; sai role
  nhận HTTP 403.
- Account scope được nạp từ `user_account_access` ở mỗi request; admin và
  reviewer xem các account active, người dùng khác chỉ xem account được cấp quyền.
- API admin thu hồi quyền xóa grant tương ứng trong PostgreSQL.

## Account Evidence API

`GET /api/v1/accounts/{account_id}/evidence` yêu cầu Bearer JWT và kiểm tra
account scope từ database trước khi truy vấn evidence. ADMIN được truy cập mọi
account active theo chính sách hiện tại; SALES/SERVICE chỉ được truy cập account
được cấp quyền. Account không tồn tại hoặc không active trả `404` sau khi caller
qua kiểm tra quyền; account không có dữ liệu vẫn trả `200` với `items: []`.

Response chứa commercial quotation/order records và PDF text đã lưu. Chỉ PDF
với `is_usable=true` được trả về. Hỗ trợ `evidence_type` (`ALL`, `COMMERCIAL`,
`PDF`), các bộ lọc commercial `source_system`, `record_type`, `status`,
`currency`, và phân trang `limit` (1-100, mặc định 50) cùng `offset` (mặc định
0). Bộ lọc commercial không loại PDF khỏi kết quả `ALL`.

## Gọi API và chạy Postman collection

Các request bảo vệ dùng `Authorization: Bearer <access_token>`. Login trả JWT;
client gửi JWT đó trong header khi gọi account search và Evidence. OpenAPI tại
`/openapi.json` mô tả schema thành công, BearerAuth, cùng lỗi `401`, `403` và
`404` của Evidence.

Ví dụ PowerShell dùng biến môi trường cho credential, không đưa mật khẩu hoặc
token vào source:

```powershell
$baseUrl = "http://localhost:8000"
$loginBody = @{
    email = $env:C360_LOGIN_EMAIL
    password = $env:C360_LOGIN_PASSWORD
} | ConvertTo-Json
$login = Invoke-RestMethod "$baseUrl/api/v1/auth/login" `
    -Method Post -ContentType "application/json" -Body $loginBody
$headers = @{ Authorization = "Bearer $($login.access_token)" }

Invoke-RestMethod "$baseUrl/api/v1/accounts/search?q=ABC" -Headers $headers
Invoke-RestMethod "$baseUrl/api/v1/accounts/$env:C360_ACCOUNT_ID/evidence" `
    -Headers $headers
```

Request minh họa login (placeholder, không phải thông tin đăng nhập):

```json
{
  "email": "developer@example.invalid",
  "password": "<local-password>"
}
```

Response minh họa đã ẩn token:

```json
{
  "access_token": "<redacted>",
  "token_type": "Bearer",
  "expires_in": 900,
  "user": {
    "id": "<user-id>",
    "email": "developer@example.invalid",
    "role": "SALES",
    "full_name": "Example User"
  }
}
```

Account search nhận `q` và trả danh sách trong account scope của caller. Evidence
nhận `account_id` cùng các filter/pagination ở trên; PDF trong kết quả chỉ có
`is_usable: true`. Ví dụ request/response dùng dữ liệu minh họa:

```http
GET {{base_url}}/api/v1/accounts/search?q=Example
Authorization: Bearer {{access_token}}
```

Response Evidence của account không có record:

```json
{
  "results": [
    {
      "id": "00000000-0000-4000-8000-000000000002",
      "legal_name": "Example Account Ltd",
      "tax_code": null,
      "industry": "Example",
      "status": "ACTIVE",
      "match_status": "SINGLE"
    }
  ],
  "requires_manual_selection": false
}
```

```http
GET {{base_url}}/api/v1/accounts/00000000-0000-4000-8000-000000000001/evidence?limit=50&offset=0
Authorization: Bearer {{access_token}}
```

```json
{
  "account_id": "00000000-0000-4000-8000-000000000001",
  "items": [],
  "pagination": {
    "limit": 50,
    "offset": 0,
    "total": 0,
    "has_more": false
  }
}
```

Evidence trả `401` khi thiếu/sai token, `403` khi account ngoài scope, và `404`
khi account không tồn tại (sau kiểm tra quyền). Các schema response và status này
cũng được mô tả trong OpenAPI/Swagger.

Import `postman/Customer360-Dev.postman_collection.json` và
`postman/Customer360-Dev.postman_environment.json` vào Postman. Điền
`login_email` và `login_password` trong environment cục bộ (không export hoặc
commit credential/token), chọn environment rồi chạy collection. Login lưu token
vào `access_token` trong environment; collection tiếp tục kiểm tra account
search, Evidence thành công, account ngoài scope (`403`) và request không token
(`401`). Kết quả chạy dev được ghi trong `postman/DEV-RUN-RESULTS.md`.

## Crosswalk mapping và review

- ADMIN/SALES tải PDF nguồn lên bằng `POST /api/v1/crosswalk/pdf`. File phải
  vượt qua các bước kiểm tra bảo mật và được lưu dưới thư mục `crosswalk` trong
  `UPLOAD_DIR`; response trả về `upload_id` và trạng thái `PENDING`. Sau khi
  gắn Account, trạng thái duyệt của PDF được lấy từ Crosswalk mapping.
- `POST /api/v1/crosswalk` cho ADMIN/SALES tạo mapping từ `source_pdf_upload_id`
  vừa nhận. API kiểm tra Account đang hoạt động, quyền account scope, file đã
  upload và mapping trùng; client không được tự gửi đường dẫn file. Mapping mới
  có trạng thái `PENDING`.
- `GET /api/v1/crosswalk` cho ADMIN/REVIEWER xem danh sách; SALES chỉ xem
  mapping do chính mình tạo trong account scope của họ.
- `PATCH /api/v1/crosswalk/{crosswalk_id}/review` cho ADMIN/REVIEWER chuyển
  mapping đang `PENDING` sang `APPROVED` hoặc `REJECTED`, lưu reviewer và thời
  điểm quyết định. Người tạo mapping và người upload PDF đều không thể tự review;
  một quyết định cuối không thể bị ghi đè.
- ADMIN/REVIEWER tải/xem PDF nguồn đã gắn với mapping qua
  `GET /api/v1/crosswalk/{crosswalk_id}/pdf`. API chỉ phục vụ file nằm trong
  thư mục Crosswalk, không nhận đường dẫn file từ request.
- Khi tạo mapping, backend trích xuất text theo từng trang từ PDF đã upload và
  lưu cùng Account, số trang, checksum và ID upload Crosswalk. PDF không có text
  chọn được vẫn gắn provenance nhưng trang đó không usable.
- Briefing chỉ lấy PDF text có liên kết upload rõ ràng tới mapping `APPROVED`,
  thuộc đúng Account, có text và `is_usable=true`. Mapping `PENDING`/`REJECTED`,
  PDF không usable và dữ liệu PDF cũ chưa có liên kết upload sẽ bị loại khỏi
  Briefing/Citation. Nếu không có nguồn đủ điều kiện, Briefing vẫn có đủ sáu
  section và nêu rõ chưa có text PDF Crosswalk usable được duyệt.

Trên Swagger UI (`/docs`), đăng nhập qua `POST /api/v1/auth/login` và nhập
Bearer token bằng **Authorize**. Thử lần lượt upload PDF, tạo mapping bằng
`upload_id`, lọc `PENDING`, review bằng một ADMIN/REVIEWER khác người tạo, rồi
tải PDF bằng ADMIN. Chạy `python -m app.migrate` để áp dụng migration trước
khi khởi động API.

## Security validation khi import

Admin uploads are checked before they enter the import queue:

- `POST /api/v1/admin/crosswalk/pdf/preview`: ADMIN-only, runs the same PDF
  security gates before extracting text, and returns a bounded preview plus
  editable source-account ID/name suggestions. It does not create a Crosswalk
  row or retain the uploaded PDF; scanned PDFs return `NEEDS_OCR`.
- `POST /api/v1/admin/import/pdf`: Gate 1 validates PDF structure/safety, Gate 2
  scans for prompt injection, and Gate 3 detects PII.
- `POST /api/v1/admin/import/csv`: Gate 1 is recorded as `SKIP` because it only
  applies to PDF; Gate 2 scans prompt injection and Gate 3 detects/masks PII.
- The response includes each gate result, an `ACCEPT`/`REJECT` decision, and a
  rejection reason. Gate errors fail closed. Rejected uploads are quarantined;
  accepted CSVs with PII use the masked copy.
- The decision and gate results are stored in `import_jobs.warnings`; the
  rejection reason is also stored in `import_jobs.error_message`. The job status
  is `PROCESSING` for accepted uploads and `FAILED` for rejected uploads. Uploads
  and reports are retained under the configured upload/report directories.
- Docker Compose mounts upload storage as a named volume. The API image includes
  `security_scripts` and the PDF text validator used by Crosswalk preview.

## Dùng chung PostgreSQL trên Supabase (development)

Nhóm có thể dùng chung một Supabase project để kết nối vào database development. Lấy chuỗi kết nối tại **Supabase Dashboard → Connect → Session pooler**. Session Pooler dùng cổng `5432`, hỗ trợ mạng IPv4 và giữ kết nối theo session, phù hợp với backend và Alembic migrations.

### Thiết lập cho thành viên mới

1. Clone repository và mở terminal tại thư mục `customer360-backend`.
2. Tạo file `.env` từ mẫu:

   ```powershell
   Copy-Item .env.example .env
   ```

3. Mở `.env`, thay `DATABASE_URL` bằng Session Pooler URL dùng chung của nhóm. Copy nguyên host và username từ Supabase Dashboard, không tự đoán hostname. URL cần có `sslmode=require`; nếu mật khẩu có ký tự đặc biệt, URL-encode mật khẩu trước khi đưa vào URL.
4. Cài dependencies (nên dùng virtual environment) và áp dụng schema:

   ```powershell
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   python -m pip install -r requirements.txt
   alembic upgrade head
   ```

   Có thể chạy `alembic upgrade head` nhiều lần; Alembic chỉ áp dụng migration còn thiếu. Docker Compose cũng chạy migration tự động trước khi khởi động API.
5. Khởi động backend theo lệnh phù hợp bên dưới, rồi kiểm tra kết nối database:

   ```powershell
   Invoke-RestMethod http://127.0.0.1:8000/health/db
   ```

   Đây là endpoint `GET /health/db` của FastAPI. Flask API cũ chạy cổng `5000` và không nhất thiết cung cấp endpoint kiểm tra database này.

### Chạy backend

Chạy FastAPI:

```powershell
uvicorn app.main:app --reload --port 8000
```

Hoặc chạy Docker Compose từ thư mục `customer360-backend`:

```powershell
docker compose up -d --build
```

Compose đọc `.env` để lấy `DATABASE_URL`. PostgreSQL local trong Compose vẫn được khởi động, nhưng khi `DATABASE_URL` trỏ Supabase thì API dùng Supabase. API: `http://127.0.0.1:8000`; liveness: `http://127.0.0.1:8000/health`; database health: `http://127.0.0.1:8000/health/db`.

### Pooler và migration

- Session Pooler dùng cổng `5432`. Dạng URL tổng quát là `postgresql+psycopg://postgres.<project-ref>:<password>@<host-lấy-từ-dashboard>:5432/postgres?sslmode=require`.
- Shared Transaction Pooler dùng cổng `6543`, chủ yếu dành cho workload ngắn hạn/serverless. Nó có giới hạn về session state và prepared statements; dùng Session Pooler hoặc direct connection cho Alembic migrations. Lấy URL phù hợp từ Dashboard và không tự thay cổng để đổi mode.
- `config.py` tự chuẩn hóa scheme `postgres://` và `postgresql://` thành `postgresql+psycopg://`, đồng thời thêm `sslmode=require` cho hostname Supabase nếu chưa có tham số SSL.
- `.env` đã được Git bỏ qua. Không commit hoặc chia sẻ file chứa mật khẩu qua repository/chat. Chia sẻ URL qua password manager hoặc secret manager của nhóm.
- Mọi thành viên sẽ thao tác trên cùng dữ liệu và schema development. Chạy migration trước khi dùng phiên bản code mới, tránh chạy các migration khác nhau đồng thời, và không dùng credential development chung cho production.

## PostgreSQL local (tùy chọn)

Nếu API chạy trong Docker Compose và cần dùng PostgreSQL local của Compose, đổi `DATABASE_URL` trong `.env` thành:

```text
postgresql+psycopg://customer360:local-dev-only@postgres:5432/customer360
```

Nếu API chạy trực tiếp trên máy (không ở trong container), dùng `localhost:5433`. Compose map cổng host `5433` tới cổng container `5432` để tránh xung đột với PostgreSQL khác đang chạy trên máy.
