# Postman collection: development run record

- Date: 2026-12-16
- Runner: Newman 6.2.3
- Target: local Docker Compose API at `http://localhost:8000`
- Collection: `Customer360-Dev.postman_collection.json`
- Environment: `Customer360 Development`
- Credential handling: login values were transient runtime overrides and were
  not recorded in this report. The committed Postman environment keeps the
  password and token values empty; base URL and account fixtures were loaded
  from that environment file.

| Request | Expected | Result |
| --- | --- | --- |
| Login | 200 | Pass |
| Account search, authenticated | 200 | Pass |
| Evidence for in-scope account | 200 | Pass |
| Evidence for out-of-scope account | 403 | Pass |
| Evidence without a token | 401 | Pass |

Run summary: **5 requests, 10 assertions, 0 failures** (684 ms). The success
checks also verified the Evidence response account ID, response shape, and that
returned PDF items have `is_usable=true`.
