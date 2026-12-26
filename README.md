# UAE PriceCompare (Resonwave)

Clean final website/app package for the UAE PriceCompare sandbox build.

## What's included

- `apps/api` — FastAPI backend (auth/RBAC, merchant branches, CSV/XLSX ingestion, public search, smart-basket optimizer, WhatsApp lead redirect, commercial API endpoints, admin/merchant APIs).
- `apps/web` — Next.js web UI (search, smart basket, merchant portal, admin).
- `docker/` — Caddy config and DB init.
- `docs/sop/` — SOPs, sample CSVs, and project reference documents.
- `scripts/start-local.ps1` — Windows helper to start API + web locally (idempotent).
- `docker-compose.yml` — Full stack (`db` Postgres, `redis`, `api`, `worker`, `web`, `caddy`).
- `.github/workflows/ci.yml` — CI workflow.

## Demo accounts (local sandbox)

- Admin: `admin@localhost.test` / `Admin123!ChangeMe`
- Merchant A: `storea@localhost.test` / `Password123!`
- Merchant B: `storeb@localhost.test` / `Password123!`

> Change all credentials and secrets before any real deployment.

## Quick start (Docker)

```powershell
Copy-Item .env.example .env
# Edit .env with real secrets before use
docker compose up --build
```

Open http://localhost (Caddy proxies web + API).

## Run locally (without Docker)

### 1) API

```powershell
cd apps/api
py -3.12 -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt -r requirements-dev.txt
$env:DATABASE_URL="sqlite:///./sandbox.db"
$env:SECRET_KEY="replace-with-a-long-random-secret"
$env:ADMIN_BOOTSTRAP_PASSWORD="Admin123!ChangeMe"
$env:ADMIN_BOOTSTRAP_EMAIL="admin@localhost.test"
$env:CORS_ORIGINS="http://localhost:3000,http://localhost"
$env:PUBLIC_BASE_URL="http://localhost:3000"
$env:APP_ENV="sandbox"
.\.venv\Scripts\python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

API health: http://localhost:8000/api/health

### 2) Web

```powershell
cd apps/web
npm install
$env:NEXT_PUBLIC_API_BASE_URL="http://localhost:8000/api/v1"
npx next dev -p 3000
```

Web: http://localhost:3000

### Windows auto-start helper

`scripts/start-local.ps1` starts missing services (API on `127.0.0.1:8000`, web on `127.0.0.1:3000`) and writes logs to `logs/`.

```powershell
.\scripts\start-local.ps1            # start missing services
.\scripts\start-local.ps1 -Stop      # stop services
```

## Key behaviors

- Merchant identity is derived from session (not request body); role checks enforced.
- CORS uses an env allowlist (no wildcard).
- Secrets/config come from env; weak defaults are rejected by settings validation.
- Upload parsing preserves leading zeros (string dtypes); invalid GTIN check digit is a warning, not a hard reject.
- Only mapped allow-listed columns are imported; sensitive columns (cost/margin/etc.) are warned.
- Price changes are append-only in history/audit log; re-uploading the same file hash is a no-op.
- Smart basket compares complete baskets only; no savings figure when no single store has all items; split is recommended only when savings >= configured minimum.

## Verified acceptance checks (sandbox)

- `pytest`: 2 passed (merchant isolation + re-upload no-op).
- All 6 SOP CSVs publish: 10/10/8 and 10/8/8 rows.
- Two stores remain separate for the same barcode.
- Smart basket (Sharjah): Store A = 122.15 AED, Store B = 121.80 AED, split = 118.35 AED, saving = 3.45 AED.
  - min saving 5.00 => `SINGLE_STORE_ONE_STOP` (Store B)
  - min saving 3.00 / 0 => `MULTI_STORE_SPLIT`

## Production checklist (required before real use)

- Switch to Postgres + managed secrets; enable HTTPS/domain.
- Enforce strong admin auth/2FA and production secret validation.
- Add backups, monitoring, rate limiting/quota enforcement, and load testing.
- Complete legal/source-permission review for any web-collected data.
- Wire production WhatsApp merchant config/proxy trust settings.
