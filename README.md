# Customer 360 Briefing Tool

Customer 360 uses a React/TypeScript frontend (TSX) and a FastAPI backend. Vite serves the frontend from `customer360-frontend/src` and proxies `/api/v1` requests to FastAPI. PostgreSQL backs authentication, account scope, briefing records, citations, and import job records.

## Run locally (Docker Desktop)

1. Install Node.js 22.12+ (or 20.19+) and npm. Install frontend packages once with `cd customer360-frontend` then `npm install`.
2. Start the backend, PostgreSQL, and Redis with `run_backend.bat` (or run `docker compose up --build` from `customer360-backend`). On first start, the launcher copies `.env.example` to `.env`.
3. Start the frontend with `run_frontend.bat` or run `npm run dev` from `customer360-frontend`. Vite serves it on port 5173.
4. Open <http://localhost:5173>. FastAPI is at <http://localhost:8000>; interactive API docs are at <http://localhost:8000/docs>.

Vite provides hot reload for the TSX app and proxies API calls to port 8000. Set `API_PROXY_TARGET` if FastAPI runs on another host. Production assets can be generated with `npm run build` and previewed with `npm run preview`.

The local development seed accounts are documented in [customer360-backend/README.md](customer360-backend/README.md). Demo seed data is for local development only.

## Main API flows

- `POST /api/v1/auth/login` returns a signed JWT.
- `GET /api/v1/accounts/search?q=...` searches within the authenticated user's account scope.
- `/api/v1/briefings/...` creates and returns a persisted briefing from available commercial and screened PDF records, plus citations.
- Admin-only `POST /api/v1/admin/import/csv` and `/pdf` run security validation before accepting or quarantining an upload.

The TSX application includes email login, scoped account search, the six backend briefing sections, citations, and an admin-only CSV/PDF security-validation upload screen. The briefing currently reads stored commercial records and screened PDF text; contact, interaction, and service-issue sections report when those source records are unavailable. Accepted imports are queued, but downstream processing into account-linked business records is not implemented yet.

See [TODO.md](TODO.md) for the migration and integration checklist.
