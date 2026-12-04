# Project TODO

## FastAPI migration

- [x] Select FastAPI/PostgreSQL as the canonical backend.
- [x] Select React/TypeScript (TSX) as the canonical frontend and build it with Vite.
- [x] Connect TSX login, scoped account search, all six briefing sections, citations, and admin CSV/PDF validation upload to FastAPI with Bearer JWT.
- [x] Serve the TSX build through Node and proxy `/api/v1` to FastAPI.
- [x] Update the frontend launcher and project startup documentation.
- [x] Remove the unused Flask routes/factory and Flask dependencies after switching the frontend API client.
- [x] Install PyMuPDF and run the security import service tests (3 passed).
- [x] Run the backend API, RBAC, and security import tests (28 passed).
- [ ] Manually verify browser login, account search, and briefing display against a running local database.
- [ ] Manually verify admin CSV/PDF uploads in a running browser environment. Docker Compose could not access Docker Engine, though PostgreSQL was available to the test suite.

## Follow-up product work

- [ ] Expand briefing source models and generation to cover contacts, interactions, service issues, and account-linked PDF/CSV imports.
- [x] Build and connect the TypeScript briefing and admin upload pages as the served frontend.
- [x] Add a visible admin-only CSV/PDF upload screen to the served frontend and connect it to the validation API.
- [ ] Implement downstream processing of accepted import jobs into the intended customer data models.
