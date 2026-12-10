# Customer 360 Backend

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
