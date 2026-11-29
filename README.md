# Customer 360 — TypeScript Migration

## Cấu trúc dự án sau khi chuyển đổi

```
Cust360-brief/
├── customer360-backend/          # Express + TypeScript
│   ├── src/
│   │   ├── index.ts              # Entry point
│   │   ├── app.ts                # Express app factory
│   │   ├── types/index.ts        # Shared types
│   │   ├── lib/prisma.ts         # Prisma singleton
│   │   ├── middleware/
│   │   │   └── authenticate.ts   # JWT middleware + requireRole()
│   │   ├── routes/
│   │   │   ├── authRoutes.ts     # POST /api/auth/login, /logout
│   │   │   └── accountRoutes.ts  # GET /api/accounts/search, /:id/briefing
│   │   ├── services/
│   │   │   ├── authService.ts    # loginUser() — DB + bcrypt
│   │   │   └── authorizationService.ts  # recheckPermissions() — DB query
│   │   └── utils/
│   │       ├── security.ts       # hashPassword, verifyPassword, validateLoginInput
│   │       ├── jwt.ts            # signToken, verifyToken
│   │       └── audit.ts          # recordAuditLog() — write to DB
│   ├── prisma/schema.prisma      # Prisma schema (tất cả bảng từ init.sql)
│   ├── package.json
│   ├── tsconfig.json
│   └── .env.example
│
└── customer360-frontend/         # Vanilla HTML/CSS + TypeScript
    ├── src/
    │   ├── app.ts                # App router (TypeScript)
    │   ├── types/api.ts          # Frontend types
    │   ├── services/api.ts       # ApiService với typed responses + token storage
    │   └── components/
    │       ├── login.ts          # LoginComponent (TypeScript)
    │       ├── search.ts         # SearchComponent (TypeScript)
    │       └── toast.ts          # Toast (TypeScript)
    ├── public/                   # Static files (HTML/CSS không đổi)
    ├── server.ts                 # Static file server (TypeScript)
    ├── tsconfig.json
    └── package.json
```

## Cài đặt & Chạy

### Backend

```bash
cd customer360-backend

# Cài dependencies
npm install

# Tạo file .env từ example
cp .env.example .env
# Điền DATABASE_URL và JWT_SECRET vào .env

# Generate Prisma client
npm run prisma:generate

# Chạy migration tạo bảng
npm run prisma:migrate

# Dev mode
npm run dev

# Production build
npm run build && npm start
```

### Frontend

```bash
cd customer360-frontend

# Cài TypeScript
npm install

# Compile TypeScript -> JS (output vào public/js/ts-compiled/)
npm run build

# Chạy server
npm start
```

## Thay đổi chính so với bản Python/JS

| Thành phần | Python/JS cũ | TypeScript mới |
|---|---|---|
| Backend runtime | Python + Flask | Node.js + Express |
| ORM | SQLAlchemy (chưa dùng) | Prisma (kết nối DB thực) |
| Password | Không hash | bcrypt (12 rounds) |
| Token | String giả `mock-jwt-token-*` | JWT thực với expiry |
| Auth middleware | Không có | `authenticate` + `requireRole` |
| Account scope | Hardcode set | Query `user_account_access` DB |
| Audit log | In-memory list | Ghi vào bảng `audit_logs` DB |
| Type safety | Không có | TypeScript strict mode |
