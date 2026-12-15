# Customer 360 — Review Frontend & Hướng dẫn chạy source

Tài liệu này gồm: công nghệ đã sử dụng, những gì đã làm được, đánh giá code frontend, và hướng dẫn chạy toàn bộ source code (backend + database + frontend) để phát triển và kiểm thử.

- Phạm vi review: `customer360-frontend/`
- Ngày review: 2026-12-04
- Nhánh: `KAN-18-Cb-Design-the-API-Specification-Swagger-OpenAPI-Project-Structure`

---

## 1. Tổng quan kiến trúc

| Hạng mục | Giá trị |
| --- | --- |
| Framework | React 19 + TypeScript |
| Build tool | Vite 8 |
| Routing | react-router-dom 7 |
| Test | Vitest + Testing Library (jsdom) |
| Style | CSS Modules theo trang + design tokens tập trung |
| Backend | FastAPI (Python) + PostgreSQL + Redis |
| State | React state cục bộ, sessionStorage cho phiên đăng nhập |

### 1.1 Cấu trúc thư mục frontend

```
customer360-frontend/
├── index.html
├── package.json
├── vite.config.ts          # cấu hình dev server + proxy /api/v1 -> :8000
├── vitest.config.ts
├── tsconfig.json           # strict, noUnusedLocals, verbatimModuleSyntax
└── src/
    ├── main.tsx            # entry: nạp tokens.css + app.css, mount App
    ├── App.tsx             # router + layout + state tìm kiếm/phiên
    ├── app.css             # style global
    ├── components/
    │   ├── ui/             # bộ primitive dùng chung (Button, Input, Alert, Badge, Card, Select, Table, Modal, Drawer)
    │   ├── citation/       # CitationBadge, EvidencePanel (UX-05), BriefingStatement (mock)
    │   ├── feedback/       # FeedbackForm (UX-06)
    │   └── briefing/       # ExportPDFButton (dùng thật) + các *Card (mock, chưa nối)
    ├── pages/
    │   ├── LoginPage.tsx           # UX-02 + đăng ký
    │   ├── AccountSearchPage.tsx   # UX-03
    │   ├── BriefingPage.tsx        # UX-04/05/06
    │   ├── NotFoundPage.tsx
    │   └── admin/                  # ImportPage, AccessManagementPage, AuditLogPage, CrosswalkReviewPage
    ├── services/
    │   ├── apiClient.ts            # client API tập trung + ApiError
    │   └── citationService.ts      # (mock, chưa nối)
    ├── hooks/useCitations.ts       # (mock, chưa nối)
    ├── data/briefing.mock.ts       # (mock, chưa nối)
    ├── styles/tokens.css           # design tokens (màu, spacing, radius, ...)
    ├── styles/briefing.css         # style riêng cho BriefingPage
    └── types/
        ├── api.ts                  # type khớp backend (snake_case)
        └── briefing.ts             # type cho mock
```

### 1.2 Luồng điều hướng (route)

| Route | Trang | Ghi chú |
| --- | --- | --- |
| `/login` | `LoginPage` | Ẩn khi đã đăng nhập |
| `/accounts` | `AccountSearchPage` | Mặc định sau đăng nhập |
| `/accounts/:accountId/briefing` | `BriefingPage` | Dùng `useParams` cho `accountId` |
| `/admin/imports` | `ImportPage` | Chỉ ADMIN (guard ở cấp page) |
| `/admin/access` | `AccessManagementPage` | Chỉ ADMIN |
| `/admin/audit` | `AuditLogPage` | Chỉ ADMIN |
| `/steward/crosswalk` | `CrosswalkReviewPage` | Chỉ ADMIN |
| `*` | `NotFoundPage` | |

---

## 2. Công nghệ đã sử dụng (frontend)

### 2.1 Thư viện & công cụ

| Công nghệ | Phiên bản | Vai trò |
| --- | --- | --- |
| React | ^19.2.0 | Thư viện xây dựng UI (function component + hooks) |
| React DOM | ^19.2.0 | Render ra DOM (`createRoot`) |
| TypeScript | ^5.9.3 | Ngôn ngữ, bật `strict` + `noUnusedLocals` + `verbatimModuleSyntax` |
| Vite | ^8.0.0 | Dev server (HMR) và bundler cho production |
| @vitejs/plugin-react | ^6.0.0 | Hỗ trợ JSX + Fast Refresh |
| react-router-dom | ^7.18.7 | Điều hướng SPA (Routes, NavLink, useParams, useNavigate) |
| CSS Modules | (tích hợp sẵn trong Vite) | Style cô lập theo component/trang (`*.module.css`) |
| Vitest | ^5.1.2 | Chạy unit test |
| jsdom | ^29.1.1 | Môi trường DOM giả lập cho test |
| @testing-library/react | ^16.3.3 | Render & kiểm thử component |
| @testing-library/jest-dom | ^8.0.0 | Matcher DOM (`toBeInTheDocument`, …) |
| @testing-library/user-event | ^14.6.14 | Mô phỏng tương tác người dùng |

### 2.2 API & trình duyệt

| Công nghệ | Vai trò |
| --- | --- |
| Fetch API (native) | Gọi HTTP tới backend (không dùng axios) — `services/apiClient.ts` |
| Vite dev proxy | Proxy `/api/v1` → `http://127.0.0.1:8000` tránh CORS khi phát triển |
| Web Storage (`sessionStorage`) | Lưu JWT + thông tin user cho phiên đăng nhập |
| AbortController | Huỷ request khi rời trang (`useCitations`); huỷ thao tác đang chạy |
| Blob + `URL.createObjectURL` | Tải file PDF xuất về máy (`ExportPDFButton`) |
| `Intl.DateTimeFormat('vi-VN')` | Định dạng ngày/giờ hiển thị |
| CustomEvent (`customer360:unauthorized`) | Phát tín hiệu hết phiên từ `apiClient` để `App` đăng xuất |

### 2.3 Kiến trúc & quy ước

- **Design tokens** tập trung trong `src/styles/tokens.css` (CSS custom properties: màu, font, spacing thang 4px, radius, shadow, breakpoint, z-index, transition).
- **Bộ UI primitive dùng chung** ở `src/components/ui/` (Button, Input, Select, Alert, Badge, Table, Card, Modal, Drawer), export qua barrel `components/ui/index.ts`.
- **CSS Modules** cho style cấp trang/component; lớp style global ở `src/app.css` và `src/styles/briefing.css`.
- **Tách lớp rõ ràng**: `pages/` (trang) — `components/` (UI) — `services/` (gọi API) — `types/` (type khớp backend, snake_case) — `hooks/`.

---

## 3. Những gì đã làm được

### 3.1 Các hạng mục giao diện (theo mã UX)

| Mã | Tính năng | Trạng thái | File chính |
| --- | --- | --- | --- |
| UX-02 | Trang đăng nhập & quản lý phiên (báo hết hạn phiên) | Hoàn tất | `pages/LoginPage.tsx` |
| (bổ sung) | Chức năng **đăng ký** tài khoản (tự đăng nhập sau khi đăng ký) | Hoàn tất (chưa commit) | `pages/LoginPage.tsx`, `POST /auth/register` |
| UX-03 | Tìm kiếm tài khoản theo tên/MST, chọn kết quả, xử lý trường hợp mơ hồ, giữ kết quả khi quay lại từ Briefing | Hoàn tất | `pages/AccountSearchPage.tsx`, `App.tsx` |
| UX-04 | Bảng điều khiển tóm tắt Briefing: 6 phần, 4 trạng thái (đang tạo/hoàn tất/thất bại/bị chặn), cảnh báo dữ liệu cũ, trạng thái rỗng, bố cục responsive | Hoàn tất | `pages/BriefingPage.tsx` |
| UX-05 | Trích dẫn `[n]` trong nội dung + panel nguồn bằng chứng (drawer), trạng thái citation không hợp lệ/thiếu nguồn | Hoàn tất | `components/citation/CitationBadge.tsx`, `EvidencePanel.tsx` |
| UX-06 | Biểu mẫu phản hồi/báo cáo sự cố gắn briefing + phần, có xác thực & chặn đóng khi chưa gửi | Hoàn tất (UI); chờ API backend | `components/feedback/FeedbackForm.tsx` |
| UX-07 | Xuất PDF briefing | Hoàn tất (backend trả PDF demo có watermark) | `components/briefing/ExportPDFButton.tsx` |
| UX-08 | Admin nhập CSV/PDF kèm kiểm tra bảo mật (Gate 1/2/3) | Hoàn tất | `pages/admin/ImportPage.tsx` |
| UX-09 | Admin thu hồi quyền truy cập tài khoản | Hoàn tất (UI) | `pages/admin/AccessManagementPage.tsx` |
| UX-10 | Admin Audit Log | Hoàn tất (UI); chờ API `GET /admin/audit-logs` | `pages/admin/AuditLogPage.tsx` |
| UX-11 | Data Steward Crosswalk Review | Hoàn tất (UI); chờ Crosswalk API | `pages/admin/CrosswalkReviewPage.tsx` |

### 3.2 Hạ tầng frontend đã dựng

- **Router + layout** đầy đủ: header (brand, nav, menu người dùng), footer, trang 404, và phân quyền hiển thị menu theo role (ADMIN/SALES/SERVICE).
- **Bộ 9 UI primitive** có export tập trung; `Modal`/`Drawer` hỗ trợ focus trap, đóng bằng `Escape`, `aria-modal`, trả focus khi đóng.
- **API client tập trung** (`services/apiClient.ts`): một hàm `request()` dùng chung, `ApiError` mang mã HTTP, tự xử lý 401 để đăng xuất.
- **Luồng xác thực**: đăng nhập/đăng ký → lưu phiên → gọi API kèm Bearer token → hết hạn thì tự về trang đăng nhập.
- **Xử lý trạng thái đầy đủ**: loading / error / empty / disabled ở các trang chính.
- **Design tokens + CSS Modules** thống nhất giao diện.

### 3.3 Kiểm thử & chất lượng

- Test đã có: `components/citation/CitationBadge.test.tsx` và `pages/admin/AdminUxFlows.test.tsx` (bao phủ UX-07 → UX-11).
- `npm run build` (`tsc --noEmit` + `vite build`) **pass**.
- TypeScript cấu hình nghiêm ngặt, không cho phép biến/tham số thừa.

### 3.4 Còn tồn đọng / chờ backend

- Feedback API (`POST /briefings/{id}/feedback`) chưa tồn tại → `FeedbackForm` sẽ nhận 404 khi gửi.
- Audit Log API (`GET /admin/audit-logs`) và Crosswalk Review API chưa có ở backend.
- Export PDF hiện là bản demo có watermark, chưa phải báo cáo chính thức.
- Còn một số file mock chưa nối vào routing (xem mục 4.2).
- Chức năng đăng ký đang ở working tree, chưa commit/push.

---

## 4. Đánh giá code frontend

### 4.1 Điểm mạnh

- **TypeScript strict**: `strict`, `noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax` — bắt lỗi sớm, buộc import type tường minh.
- **Design tokens tập trung** trong `styles/tokens.css` (màu, typography, spacing thang 4px, radius, shadow, breakpoint, z-index). Quy ước "không hard-code" được ghi rõ trong file.
- **Bộ UI primitive** đầy đủ ở `components/ui/` và barrel export gọn gàng ở `components/ui/index.ts`.
- **Accessibility tốt**: `Modal` và `Drawer` có focus trap, trả focus khi đóng, đóng bằng `Escape`, `role="dialog"`, `aria-modal="true"`, khóa scroll body.
- **API client tập trung** (`services/apiClient.ts`): một hàm `request()` chung, `ApiError` mang `status`, tự phát event `customer360:unauthorized` khi gặp 401 để `App` đăng xuất.
- **Trạng thái UI đầy đủ**: mọi trang chính đều có trạng thái đang tải, lỗi, rỗng (loading/error/empty), bố cục responsive.
- **Bảo toàn ngữ cảnh tìm kiếm**: state tìm kiếm được nâng lên `App` nên khi quay lại từ Briefing vẫn giữ danh sách kết quả (đúng yêu cầu UX-03).
- **Proxy dev chuẩn**: `vite.config.ts` proxy `/api/v1` sang `http://127.0.0.1:8000`, tránh CORS khi phát triển.

### 4.2 Vấn đề phát hiện

Mức độ: **Cao** = nên sửa sớm, **TB** = nên sửa, **Thấp** = cân nhắc.

| # | Mức | Vị trí | Mô tả | Khuyến nghị |
| --- | --- | --- | --- | --- |
| 1 | TB | `components/briefing/*Card`, `BriefingHeader.tsx`, `data/briefing.mock.ts`, `hooks/useCitations.ts`, `services/citationService.ts`, `components/citation/BriefingStatement.tsx` | **Code mock không được nối vào đâu** (dead code). `BriefingPage` dùng trực tiếp `apiClient.getCitations` + `ApiCitation`, nên tồn tại **hai lớp citation song song** (mock dùng `CitationMap`/`citationService`, thật dùng `apiClient`). Gây nhầm lẫn và tăng bề mặt bảo trì. | Xoá phần mock không dùng, hoặc hợp nhất về một lớp citation duy nhất. |
| 2 | TB | `services/apiClient.ts` (khối lấy `detail`, khoảng dòng 46–56) | **Hiển thị lỗi 422 kém**: FastAPI trả `detail` là **mảng object** khi lỗi validation; `String((payload).detail)` biến mảng thành `"[object Object]"`, người dùng không đọc được lý do. | Chuẩn hoá `detail`: nếu là mảng thì map `loc` + `msg` thành câu đọc được. |
| 3 | TB | `src/app.css` | **Hard-code màu** (`#1769aa`, `#172b4d`, `#f4f7fb`, …) trong khi `styles/tokens.css` ghi rõ "KHÔNG hard-code màu/font/spacing/radius". Đồng thời có **trùng lặp style** giữa `app.css` và `styles/briefing.css` (cùng định nghĩa `.account-facts`...). | Chuyển sang biến token; gom style briefing về một nơi. |
| 4 | TB | `App.tsx` (`selectedAccount`) + `pages/BriefingPage.tsx` | **Mất dữ liệu khi tải lại trang**: `selectedAccount` chỉ là state trong bộ nhớ. Khi F5 tại `/accounts/:id/briefing`, `account` = `null` → header chỉ hiện mã account (route param), mất tên pháp lý/MST/địa điểm. | Thêm API lấy account theo id (hoặc lưu account đã chọn) để dựng lại khi deep-link/refresh. |
| 5 | Thấp | `services/apiClient.ts` | Gắn `Content-Type: application/json` cho **cả request GET** (không cần thiết, dù vô hại). | Chỉ set header khi có body. |
| 6 | Thấp | `hooks/useCitations.ts` | Cache module-level (`Map`) **không có cơ chế vô hiệu hoá** → citation có thể cũ nếu briefing được tạo lại. (Hiện hook chưa được dùng.) | Thêm key theo phiên bản briefing hoặc bỏ cache khi regenerate. |
| 7 | Thấp | `App.tsx` (khối `<Routes>` admin) | Route admin **render cho mọi user**, chỉ ẩn menu ở thanh điều hướng. Rủi ro thấp vì từng page đã tự guard (`userRole !== 'ADMIN'` → Alert 403) và backend trả 403. | Thêm guard ở cấp route để nhất quán và không render UI thừa. |
| 8 | Thấp | `services/apiClient.ts` (`sessionStorage`) | Token JWT lưu ở `sessionStorage` → đọc được nếu có XSS. Chấp nhận được cho nội bộ, nhưng cần lưu ý. | Cân nhắc httpOnly cookie nếu siết bảo mật hơn. |
| 9 | Thấp | `src/**/*.test.tsx` | **Test mỏng**: chỉ có `CitationBadge.test.tsx` và `AdminUxFlows.test.tsx`. Các trang chính (`LoginPage`, `AccountSearchPage`, `BriefingPage`, `EvidencePanel`, `FeedbackForm`) chưa có test. | Bổ sung test cho luồng đăng nhập/đăng ký, tìm kiếm, và các trạng thái briefing/citation/feedback. |
| 10 | Info | `services/apiClient.ts` (`submitFeedback`) + `FeedbackForm` | Endpoint `POST /briefings/{id}/feedback` **chưa có ở backend** → gọi sẽ nhận 404. Đã ghi chú rõ trong code (chủ ý của UX-06). | Nối khi backend bổ sung endpoint; giữ hợp đồng type trong `types/api.ts`. |
| 11 | Info | Toàn bộ `src/` | Chuỗi tiếng Việt **hard-code**, chưa có i18n. | Chấp nhận trong phạm vi hiện tại; tách i18n khi cần đa ngôn ngữ. |

### 4.3 Ưu tiên hành động

1. Xử lý lỗi 422 đọc được (mục 2).
2. Dọn dead code mock + hợp nhất lớp citation (mục 1).
3. Đưa `app.css` về dùng design tokens, bỏ trùng lặp (mục 3).
4. Khôi phục được account khi refresh ở trang briefing (mục 4).
5. Bổ sung test cho các trang chính (mục 9).

---

## 5. Hướng dẫn chạy source code

### 5.1 Yêu cầu môi trường

- **Node.js** 22.12+ (hoặc 20.19+) và npm.
- **Docker Desktop** (để chạy PostgreSQL, Redis, API, pgAdmin) — cách chạy dễ nhất.
- **Python 3.11+** (chỉ cần nếu muốn chạy backend trực tiếp trên máy thay vì Docker).
- Windows + PowerShell (hướng dẫn dưới đây dùng PowerShell).

### 5.2 Cách chạy đề xuất (backend bằng Docker, frontend bằng Vite)

**Bước 1 — Backend + Database (Docker Compose)**

```powershell
cd "D:\project HKDN\Cust360-brief\customer360-backend"
Copy-Item .env.example .env      # lần đầu, tạo file cấu hình
docker compose up --build -d
docker compose ps                # kiểm tra trạng thái các container
```

Compose sẽ khởi chạy 4 dịch vụ:

| Dịch vụ | Cổng | Vai trò |
| --- | --- | --- |
| `postgres` | 5432 | Database chính |
| `redis` | 6379 | Cache |
| `api` | 8000 | FastAPI backend |
| `pgadmin` | 5050 | Giao diện web quản lý PostgreSQL |

Container `api` đợi PostgreSQL healthy → chạy `alembic upgrade head` → mới khởi động uvicorn.

Kiểm tra nhanh backend:

```powershell
Invoke-RestMethod http://localhost:8000/health       # -> { "status": "ok" }
Invoke-RestMethod http://localhost:8000/health/db    # -> { "database": "ok" }
```

- Swagger UI (test API trực tiếp): http://localhost:8000/docs
- pgAdmin (quản lý database qua web): http://localhost:5050 (thông tin đăng nhập xem mục 5.6)

**Bước 2 — Frontend (Vite)**

```powershell
cd "D:\project HKDN\Cust360-brief\customer360-frontend"
npm install          # lần đầu hoặc khi package.json thay đổi
npm run dev          # khởi động dev server
```

Mở http://localhost:5173/. Vite tự proxy mọi yêu cầu `/api/v1` sang backend ở cổng 8000, nên không cần xử lý CORS khi phát triển.

### 5.3 Cách chạy nhanh bằng script có sẵn

Ở thư mục gốc repo:

- `run_backend.bat` → copy `.env.example` thành `.env` (nếu chưa có) rồi `docker compose up --build`.
- `run_frontend.bat` → `npm install` (nếu chưa có `node_modules`) rồi `npm run dev`.

### 5.4 Quản lý Docker Compose (dừng, xem log, rebuild)

Các lệnh chạy trong thư mục `customer360-backend`:

```powershell
# Xem log của một dịch vụ (ví dụ api), theo dõi realtime
docker compose logs -f api

# Xem log của tất cả dịch vụ
docker compose logs -f

# Dừng tất cả dịch vụ (giữ container & volume)
docker compose stop

# Dừng và xoá container (giữ volume dữ liệu)
docker compose down

# Dừng, xoá container và xoá luôn volume dữ liệu (cẩn thận — mất toàn bộ database!)
docker compose down -v

# Khởi động lại một dịch vụ sau khi sửa code backend
docker compose up -d --build api

# Restart tất cả
docker compose restart
```

Lưu ý: khi sửa code **backend**, cần rebuild container `api` vì code được copy vào image lúc build. Khi sửa **frontend**, Vite HMR tự cập nhật, không cần restart.

### 5.5 Cách chạy backend trực tiếp trên máy (không Docker cho API)

Chỉ dùng Docker cho database và Redis:

```powershell
cd "D:\project HKDN\Cust360-brief\customer360-backend"
docker compose up -d postgres redis
```

Rồi chạy API bằng Python (cần Python 3.11+):

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt

# Cấu hình kết nối đến PostgreSQL chạy qua Docker
$env:DATABASE_URL = "postgresql+psycopg://customer360:local-dev-only@localhost:5432/customer360"
$env:SEED_DEMO_DATA = "true"

# Tạo/cập nhật schema database
python -m alembic upgrade head

# Khởi động API với chế độ tự reload khi sửa code
python -m uvicorn app.main:app --reload --port 8000
```

Lưu ý quan trọng: khi chạy API **trong Docker**, host DB là `postgres` (tên service trong Compose). Khi chạy API **trực tiếp trên máy**, host DB là `localhost` vì Postgres được map cổng ra máy.

### 5.6 Đăng nhập & dữ liệu test

**Tài khoản seed sẵn** (khi `SEED_DEMO_DATA=true`, chỉ ở development):

| Vai trò | Email | Mật khẩu |
| --- | --- | --- |
| SALES | `sales@songnhat.com.vn` | `SecurePass123!` |
| ADMIN | `admin@songnhat.com.vn` | `AdminPass123!` |
| SERVICE | `service@songnhat.com.vn` | `ServicePass123!` |

**Tài khoản dùng để test nhanh trên môi trường local hiện tại:**

- Email: `test@songnhat.com.vn`
- Mật khẩu: `SecurePass123!`

**Thông tin kết nối PostgreSQL** (pgAdmin/DBeaver):

| Trường | Giá trị |
| --- | --- |
| Host (từ trong Compose/pgAdmin) | `postgres` |
| Host (từ máy) | `localhost` |
| Port | `5432` |
| Database | `customer360` |
| Username | `customer360` |
| Password | `local-dev-only` |

**pgAdmin** (http://localhost:5050):

- Email: `admin@customer360.dev`
- Mật khẩu: `Customer360-local-only-2026!`

> Các mật khẩu trên chỉ dành cho **phát triển cục bộ**. Không dùng cho production hay dữ liệu nhạy cảm.

**Tạo tài khoản mới**: dùng tab "Đăng ký" ở trang đăng nhập, hoặc gọi `POST /api/v1/auth/register` trên Swagger.

### 5.7 Kiểm thử & build

**Frontend (trong `customer360-frontend`):**

```powershell
npm run test:run    # chạy toàn bộ test (Vitest) một lần
npm run test        # chạy test ở chế độ watch (chạy lại khi sửa code)
npm run build       # kiểm tra type (tsc --noEmit) + build production (vite build)
npm run preview     # xem thử bản build production tại http://localhost:4173
```

**Backend (trong `customer360-backend`, cần PostgreSQL đang chạy):**

```powershell
python -m pytest -v          # chạy toàn bộ test backend
python -m pytest tests/ -k "auth" -v   # chỉ chạy test có tên chứa "auth"
```

### 5.8 Biến cấu hình môi trường (.env)

File `.env` trong thư mục `customer360-backend` (được tạo từ `.env.example` lần đầu chạy):

| Biến | Mặc định | Mô tả |
| --- | --- | --- |
| `APP_ENV` | `development` | `development` cho phép seed dữ liệu demo; `production` từ chối seed. |
| `DATABASE_URL` | `postgresql+psycopg://customer360:local-dev-only@postgres:5432/customer360` | Chuỗi kết nối PostgreSQL. Từ trong Docker container, host là `postgres`. |
| `JWT_SECRET_KEY` | `customer360-local-development-secret-change-me` | Khóa ký JWT. **Bắt buộc đổi** khi triển khai production. |
| `JWT_ACCESS_TOKEN_EXPIRE_MINUTES` | `15` | Thời hạn access token (phút). |
| `MAX_FAILED_LOGIN_ATTEMPTS` | `5` | Số lần sai mật khẩu tối đa trước khi khóa tài khoản. |
| `ACCOUNT_LOCK_MINUTES` | `30` | Thời gian khóa tài khoản (phút). |
| `SEED_DEMO_DATA` | `false` (`.env.example` để `true`) | `true` để tạo tài khoản demo khi khởi động (chỉ development). |
| `CORS_ORIGINS` | `http://localhost:3000,http://localhost:5173,...` | Danh sách origin được phép gọi API, cách nhau bởi dấu phẩy. |
| `POSTGRES_DB` | `customer360` | Tên database. |
| `POSTGRES_USER` | `customer360` | Tên user PostgreSQL. |
| `POSTGRES_PASSWORD` | `local-dev-only` | Mật khẩu PostgreSQL. |

Biến cấu hình frontend (trong `vite.config.ts`, không cần `.env`):

| Biến | Mặc định | Mô tả |
| --- | --- | --- |
| `API_PROXY_TARGET` | `http://127.0.0.1:8000` | Đích proxy `/api/v1` khi chạy `npm run dev`. |
| `VITE_API_BASE_URL` | `/api/v1` | Base URL API (thường để mặc định `/api/v1` để trỏ qua proxy). |

### 5.9 Xử lý sự cố thường gặp

| Hiện tượng | Nguyên nhân / Cách xử lý |
| --- | --- |
| Mở `http://localhost:5432` trên trình duyệt báo lỗi | Bình thường — cổng 5432 là giao thức PostgreSQL, không phải web. Dùng pgAdmin (5050) hoặc DBeaver để kết nối. |
| Container postgres lỗi `Database is uninitialized and superuser password is not specified` | Container được tạo thủ công thiếu `POSTGRES_PASSWORD`. Dùng container do Compose quản lý (đã đặt sẵn biến này). |
| Đăng nhập bị khóa "Account locked after repeated failed login attempts" | Nhập sai quá `MAX_FAILED_LOGIN_ATTEMPTS` (mặc định 5) lần → khóa `ACCOUNT_LOCK_MINUTES` (30) phút. Chờ hết thời gian hoặc chạy `docker compose exec postgres psql -U customer360 -d customer360 -c "UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE email = '<email>';"`. |
| Frontend không gọi được API | Kiểm tra backend đang chạy ở cổng 8000 và giá trị `API_PROXY_TARGET` trong `vite.config.ts`. |
| Container `api` lỗi khi khởi động | Xem log: `docker compose logs api`. Thường do PostgreSQL chưa sẵn sàng hoặc migration lỗi. |
| `docker compose up` báo port đã được dùng | Một dịch vụ khác đang chiếm cổng 5432/6379/8000/5050. Dừng dịch vụ đó hoặc sửa cổng trong `docker-compose.yml`. |
| Sửa code backend mà không thấy thay đổi | Code backend được copy vào Docker image lúc build. Chạy `docker compose up -d --build api` để rebuild. |
| Frontend báo `Cannot find module 'react-router-dom'` | Dependency mới được thêm. Chạy lại `npm install` rồi restart dev server. |
| Đổi schema DB | Chỉ dùng Alembic: `docker compose exec api alembic upgrade head` (không bật autogenerate khi ORM metadata chưa đồng bộ). |

---

## 6. Kết luận

Frontend có nền tảng tốt: TypeScript strict, design tokens tập trung, bộ UI primitive có a11y đầy đủ, và API client gọn gàng. Các điểm cần ưu tiên là **xử lý lỗi 422 đọc được**, **dọn dead code mock và hợp nhất lớp citation**, **đưa style về dùng token**, và **bổ sung test** cho các luồng chính.
