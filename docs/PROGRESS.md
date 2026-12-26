# Progress

## Status
Sandbox running on localhost (Phase 0-3 core implemented and verified; later phases partially scaffolded).

## Done
- Audited workspace: no git repo, no existing application code, no live scraper/app found.
- Read SOP pack and copied SOP/data into `docs/sop/` (originals left in place).
- Created `docs/PLAN.md`, `docs/DECISIONS.md`, `README.md`.
- Scaffolded monorepo: `apps/api` (FastAPI), `apps/web` (Next.js), `apps/worker` (arq worker stub), `agent` (placeholder), Docker Compose + Caddy + env + CI.
- Implemented core API: env config validation, session auth/RBAC, admin bootstrap, 2FA endpoints, merchant signup/approval/branches, CSV/XLSX inspect/preview/publish (mapped allow-list columns, string IDs, GTIN warning, >50% anomaly flag, dedup by file hash, price history + audit log), public search, smart basket optimizer, benchmark endpoint, admin anomaly/topup endpoints, commercial key/usage/deals endpoints, WhatsApp redirect by offer ID with dedup/atomic wallet logic.
- Implemented web UI: search, smart basket, merchant portal, admin.
- Local sandbox running: API on http://localhost:8000, Web on http://localhost:3000.

## Verification (real output)
- `apps/api` pytest: `2 passed, 3 warnings in 4.17s` (after fixes).
- Acceptance script (local API): all 6 SOP CSVs published (10,8,8,10,8,8). Basket (Sharjah): Store A 122.15 AED, Store B 121.8 AED, split 118.35 AED, saving 3.45 AED. min_saving 5.00 => SINGLE_STORE_ONE_STOP; min_saving 3.00 => MULTI_STORE_SPLIT.
- Health checks: `/api/health` => `{"ok":true,"env":"sandbox","db":"sqlite"}`; web `/` => HTTP 200.

## Blockers / limitations
- Docker is not installed on this machine, so `docker compose up --build` could not be executed here. Stack files are ready.
- Sandbox uses SQLite locally for speed; Postgres/Redis/Caddy are configured for Docker.
- Phase 4-8 not fully production-complete: full match-review UI/workflow, full agent Windows-service packaging/e2e, Redis-backed rate limits/quotas, 100k-load/perf proof, backup/restore drill, full alerts/email delivery, web-collection permission workflow.

## Next
- Run `docker compose up --build` on a Docker-capable machine.
- Complete remaining phase hardening items and add regression tests per defect list.
