# Các bước tích hợp Authentication và Authorization với PostgreSQL

## Mục tiêu

Giữ lại cấu hình PostgreSQL/Alembic đang có trên `week-5`, tích hợp phần đăng nhập và phân quyền của KAN-22, rồi xác minh luồng hoạt động trên database thật.

## Kế hoạch thực hiện

- [x] **Bảo toàn thay đổi PostgreSQL hiện tại**: tạo bản dự phòng, stash đầy đủ tracked/untracked changes, fast-forward branch, rồi khôi phục và hợp nhất cấu hình local; stash dự phòng được giữ lại.
- [x] **Tích hợp code KAN-22 vào working tree**: cập nhật nhánh `week-5` lên `origin/week-5` (commit `e412d40`), thêm model/service/router/security dependency và test; hợp nhất `main.py`, dependencies, `.env.example`, `config.py` và `database.py` với PostgreSQL hiện hữu.
- [x] **Thống nhất vòng đời schema**: Alembic là cơ chế duy nhất tạo/cập nhật schema; bỏ `create_all()` khi khởi động; dùng UUID ORM khớp schema migration và khóa ngoại hiện có. Metadata migration vẫn tắt autogenerate để tránh đề xuất xóa các bảng nghiệp vụ chưa khai báo trong ORM.
- [x] **Cấu hình môi trường an toàn**: hỗ trợ `DATABASE_URL` hoặc `POSTGRES_*`; yêu cầu DB và JWT secret đủ dài khi production; seed demo chỉ bật tường minh trong development; cập nhật `.env.example`, Compose và README.
- [x] **Hoàn thiện đăng nhập**: xác thực user trong PostgreSQL, kiểm tra bcrypt/Argon2 hash, từ chối user inactive/sai mật khẩu, áp dụng lockout và cấp JWT có thời hạn.
- [x] **Hoàn thiện xác thực và phân quyền**: xác minh JWT hết hạn/chữ ký, nạp user active từ DB, trả 401 cho token không hợp lệ và 403 khi role/account scope không phù hợp; account search, briefing generation validation và admin revoke dùng quyền/dữ liệu từ DB.
- [x] **Rà soát dữ liệu khởi tạo**: seed idempotent chạy chỉ khi bật `SEED_DEMO_DATA` ở development; production từ chối seed.
- [x] **Kiểm tra tích hợp**: cài dependency; chạy `alembic upgrade head`, `alembic current`, `SELECT 1`, health check database và toàn bộ backend tests trên PostgreSQL.
- [x] **Cập nhật tài liệu bàn giao**: ghi lệnh khởi động database, `.env`, tài khoản demo development, migration, production settings và auth flow trong README.

## Điều kiện hoàn tất

- Backend chạy với PostgreSQL được cấu hình qua environment variables.
- Alembic upgrade thành công và revision hiện tại là `head`.
- Đăng nhập chỉ xác thực user trong database; mật khẩu lưu dạng hash.
- JWT được ký và xác minh; token sai/hết hạn bị từ chối.
- Role và account scope được kiểm tra trên các API tương ứng.
- Kiểm tra đã đạt: migration `0001 (head)`, PostgreSQL `SELECT 1`, `/health/db` trả `200`, toàn bộ `22` backend tests pass.
- Branch `week-5` đã đồng bộ với `origin/week-5`; các sửa đổi tích hợp còn ở working tree để người dùng review/commit.
