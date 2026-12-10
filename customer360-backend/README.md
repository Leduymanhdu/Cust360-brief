# Customer 360 backend

## Chạy PostgreSQL và API bằng Docker Compose

Từ thư mục `customer360-backend`:

```powershell
Copy-Item .env.example .env
docker compose up --build -d
docker compose ps
```

Compose khởi chạy PostgreSQL, Redis và API. API đợi PostgreSQL sẵn sàng, chạy
`alembic upgrade head`, sau đó mới khởi động. `.env.example` bật seed dữ liệu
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
python -m alembic upgrade head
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
`SEED_DEMO_DATA`. Chạy `alembic upgrade head` như một bước triển khai trước khi
khởi động API.

## Migration

Alembic là cơ chế duy nhất tạo và cập nhật schema; backend không gọi
`metadata.create_all()` khi khởi động. Lệnh kiểm tra và áp dụng:

```powershell
python -m alembic current
python -m alembic upgrade head
```

Migration schema ban đầu nằm trong `alembic/versions`. Khi đổi schema, tạo và
review revision trước khi áp dụng. Không chạy migration autogenerate cho đến
khi metadata của toàn bộ bảng nghiệp vụ được đồng bộ; metadata ORM hiện chỉ
khai báo các bảng cần cho authentication/account scope.

## Authentication và phân quyền

- Đăng nhập truy vấn user trong PostgreSQL, kiểm tra hash bcrypt hoặc Argon2 và
  trả JWT có thời hạn.
- API được bảo vệ dùng `Authorization: Bearer <token>`. Token sai, hết hạn,
  user không tồn tại hoặc user bị vô hiệu hóa nhận HTTP 401.
- API chỉ dành cho admin kiểm tra role từ user hiện tại trong database; sai role
  nhận HTTP 403.
- Account scope được nạp từ `user_account_access` ở mỗi request; admin xem các
  account active, người dùng khác chỉ xem account active được cấp quyền.
- API admin thu hồi quyền xóa grant tương ứng trong PostgreSQL.

## Contract: account evidence

`GET /api/v1/accounts/{account_id}/evidence` yêu cầu Bearer token và chỉ trả
evidence đã lưu cho account đang active mà caller được phép truy cập. Không tạo
record thay thế khi nguồn dữ liệu trống.

### Loại evidence

- `PDF`: mỗi item là một trang PDF đã trích xuất text và qua security screening.
  Chỉ `is_usable=true` được trả về. `source_id` và `file_hash` là giá trị hash
  file nguồn được lưu; `lineage` giữ filename, hash và số trang. V1 không chốt
  thuật toán hash. `source_date` là `null` vì ngày nguồn chưa được lưu.
- `COMMERCIAL`: quotation hoặc order. `source_id` bằng `source_record_id` từ
  hệ thống nguồn; `source_system` xác định hệ thống, `lineage` lặp lại hai giá
  trị này để truy vết. `amount` là tổng tiền decimal, `currency` là `VND` hoặc
  `USD`.

### Query parameters

| Tham số | Mặc định / giới hạn | Phạm vi |
| --- | --- | --- |
| `evidence_type` | `ALL`; `ALL`, `COMMERCIAL`, `PDF` | Chọn loại evidence |
| `source_system` | Không mặc định; tối đa 100 ký tự | Chỉ commercial |
| `record_type` | `QUOTATION` hoặc `ORDER` | Chỉ commercial |
| `status` | Không mặc định; tối đa 30 ký tự | Chỉ commercial |
| `currency` | `VND` hoặc `USD` | Chỉ commercial |
| `limit` | `50`; từ 1 đến 100 | Phân trang offset |
| `offset` | `0`; số nguyên không âm | Phân trang offset |

Các bộ lọc commercial không loại hoặc lọc PDF khi `evidence_type=ALL`; chúng
không có tác dụng khi `evidence_type=PDF`. V1 không hỗ trợ lọc PDF theo
filename/hash/page/date, lọc commercial theo khoảng ngày, sắp xếp do client
chọn, cursor pagination, hoặc page/size pagination.

### Response 200

```json
{
  "account_id": "20000000-0000-4000-8000-000000000001",
  "items": [
    {
      "evidence_id": "30000000-0000-4000-8000-000000000001",
      "evidence_type": "PDF",
      "account_id": "20000000-0000-4000-8000-000000000001",
      "file_name": "quotation.pdf",
      "file_hash": "<persisted-file-hash>",
      "source_id": "<persisted-file-hash>",
      "page_number": 3,
      "extracted_text": "Extracted and screened page text",
      "source_date": null,
      "refresh_at": "2026-12-08T09:00:00Z",
      "is_usable": true,
      "lineage": {
        "evidence_id": "30000000-0000-4000-8000-000000000001",
        "source_system": null,
        "source_record_id": null,
        "file_name": "quotation.pdf",
        "file_hash": "<persisted-file-hash>",
        "page_number": 3
      }
    },
    {
      "evidence_id": "30000000-0000-4000-8000-000000000002",
      "evidence_type": "COMMERCIAL",
      "account_id": "20000000-0000-4000-8000-000000000001",
      "source_id": "ERP-ORDER-123",
      "source_system": "ERP",
      "source_record_id": "ERP-ORDER-123",
      "record_type": "ORDER",
      "status": "CONFIRMED",
      "currency": "VND",
      "amount": "125000000.00",
      "record_date": "2026-12-01",
      "refresh_at": "2026-12-08T08:30:00Z",
      "lineage": {
        "evidence_id": "30000000-0000-4000-8000-000000000002",
        "source_system": "ERP",
        "source_record_id": "ERP-ORDER-123",
        "file_name": null,
        "file_hash": null,
        "page_number": null
      }
    }
  ],
  "pagination": {
    "limit": 50,
    "offset": 0,
    "total": 2,
    "has_more": false
  }
}
```

`items` chỉ chứa records khớp với loại và bộ lọc. `total` được tính sau lọc,
trước phân trang. Kết quả sắp xếp theo `refresh_at` giảm dần, sau đó
`evidence_type` và `evidence_id` tăng dần. Khi account không có evidence, vẫn
trả `200` theo cùng schema với `items: []`, `total: 0`, `has_more: false`.

### Lỗi

| HTTP | Ý nghĩa |
| --- | --- |
| `401` | Thiếu/sai/hết hạn Bearer token hoặc user không còn active |
| `403` | User đã xác thực nhưng không có quyền trên account |
| `404` | Account không tồn tại hoặc không active (sau khi kiểm tra quyền) |
| `422` | `account_id`, query parameter hoặc giới hạn phân trang không hợp lệ |

Body lỗi theo schema chung `{"detail": "..."}`; lỗi validation `422` dùng
`detail` dạng danh sách lỗi của FastAPI.

## Security validation khi import

Admin uploads are checked before they enter the import queue:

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
  `security_scripts` so the same gates run in Docker and on the host.
