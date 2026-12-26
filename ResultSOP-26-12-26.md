# Result SOP — Price3C Form / Merchant Price Portal (26-12-26)

## 1) What this project is
A full-stack portal where merchants upload/publish product prices, and `price3c.com` consumes the live feed.

- **Frontend (merchant/admin UI):** Next.js (static export) served by a Cloudflare Worker.
- **Backend API:** FastAPI (Python) on Render.
- **Database:** Supabase Postgres (pooler connection).
- **Cache/queue-ready dependency:** Redis (present in docker stack; app config includes `REDIS_URL`).

Production endpoints (current):
- Portal: `https://form.price3c.com`
- Backend (Render): `https://price3c-form.onrender.com`
- Health: `https://price3c-form.onrender.com/api/health` (also proxied via `https://form.price3c.com/api/health`)

---

## 2) Tech stack (what each part does)

### Frontend
- **Next.js 14 + React 18 + TypeScript** (`frontend/package.json`)
  - UI pages: search, basket, login, merchant, admin (`frontend/src/app/*`).
  - Calls API via `frontend/src/lib/api.ts` using `NEXT_PUBLIC_API_BASE_URL` (defaults to `http://localhost:8000/api/v1`).
  - Uses `credentials: 'include'` so browser sends the auth cookie.
- **Tailwind CSS / PostCSS** for styling.
- **Supabase JS packages** (`@supabase/supabase-js`, `@supabase/ssr`) are installed (available for Supabase Auth/client integration).

### Edge / API Gateway (frontend delivery + API proxy)
- **Cloudflare Worker** (`frontend/worker.js`) with **Workers Static Assets** (`frontend/wrangler.jsonc`).
  - Serves the static Next.js export (`frontend/out`) via `env.ASSETS`.
  - Proxies requests starting with `/api/` to the backend origin (`env.BACKEND_ORIGIN`).
  - Adds forwarding headers: `x-forwarded-host`, `x-forwarded-proto`.
  - Route/custom domain: `form.price3c.com`.

### Backend
- **FastAPI + Uvicorn** (`backend/app/main.py`, `backend/requirements.txt`).
  - Routers: `auth`, `ingestion`, `public`, `merchant`, `admin`, `commercial`, `leads`.
  - CORS configured from `CORS_ORIGINS` env (`app.config.settings`).
  - On startup: `Base.metadata.create_all()`; for Postgres creates `pg_trgm` extension + trigram indexes; bootstraps admin user from env.
  - Health check: `GET /api/health` (runs `SELECT 1`).
- **SQLAlchemy 2.0 + psycopg (v3)** for Postgres access (`backend/app/db.py`, `backend/app/config.py`).
  - `DATABASE_URL` is normalized (`postgres://` / `postgresql://` -> `postgresql+psycopg://`).
- **Pydantic / pydantic-settings** for config/validation.
- **Auth/security:** `passlib[bcrypt]`, `python-jose`, `pyotp`, signed session cookie (`uaeprice_session`).
- **Data ingestion:** `pandas`, `openpyxl`, `python-multipart` (CSV/XLSX upload/inspect/preview/publish).
- **Other libs in stack:** Redis + ARQ (queue/worker readiness), RapidFuzz (matching), httpx/orjson.

### Database
- **Supabase Postgres** (production). Project ref: `qpzgbdomkbwoydtykzte` (ap-southeast-1).
- App schema is managed by SQLAlchemy models at startup (`create_all`) — no Alembic migration flow currently wired for deploy.

### Deployment / Infra
- **Render** web service for backend (`render.yaml`): `uvicorn app.main:app --host 0.0.0.0 --port $PORT`.
- **Cloudflare Worker** for frontend + API proxy (`frontend/wrangler.jsonc`).
- **Docker Compose** (`docker-compose.yml`) for full local/VPS stack: `db (postgres) + redis + api + web + worker + caddy`.
- **Caddy** (`docker/Caddyfile`) for Docker/VPS reverse proxy/TLS.

---

## 3) How components talk (request flow)

### Production (current split deploy)
1. User opens `https://form.price3c.com`.
2. Cloudflare Worker serves static frontend files from `out/` (`env.ASSETS`).
3. Frontend JS calls `NEXT_PUBLIC_API_BASE_URL` (set to `https://form.price3c.com/api/v1`).
4. Request hits `form.price3c.com/api/v1/*` -> Cloudflare Worker detects `/api/` and proxies to `BACKEND_ORIGIN` (`https://price3c-form.onrender.com`).
5. FastAPI handles route, reads/writes Supabase Postgres via SQLAlchemy, returns JSON.
6. Browser receives response; auth uses `uaeprice_session` cookie (sent because `credentials: 'include'`).

### Docker/VPS flow
1. User opens `https://form.price3c.com`.
2. Caddy terminates TLS and routes:
   - `/api/*` -> `api:8000` (FastAPI)
   - everything else -> `web:3000` (Next.js)

### Key API routes
- Auth: `POST /api/v1/auth/signup`, `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`, `GET /api/v1/auth/me`
- Merchant: `GET/POST /api/v1/merchant/branches`, `GET /api/v1/merchant/runs`, `GET /api/v1/merchant/benchmark`
- Ingestion: `POST /api/v1/ingestion/inspect`, `POST /api/v1/ingestion/preview`, `POST /api/v1/ingestion/publish`
- Public: `GET /api/v1/public/search`, `POST /api/v1/public/basket/optimize`, `GET /api/v1/price3c/feed`
- Leads: `GET /api/v1/leads/whatsapp/{offer_id}`
- Admin: `GET /api/v1/admin/merchants`, approve/reject, wallet topups, anomalies

---

## 4) Where the “API Gateway” works

There are **two gateway layers** depending on deployment:

1. **Cloudflare Worker gateway (production / current) — `frontend/worker.js`**
   - Public entry: `https://form.price3c.com`
   - If path starts with `/api/`: forwards to `https://price3c-form.onrender.com` (Render FastAPI).
   - Otherwise: serves static frontend assets.
   - This is the browser-facing gateway that unifies frontend + API under one domain (avoids CORS complexity and keeps cookie flow simple).

2. **Caddy gateway (Docker/VPS) — `docker/Caddyfile`**
   - Public entry: `https://form.price3c.com`
   - `handle /api/*` -> `reverse_proxy api:8000`
   - default -> `reverse_proxy web:3000`

> The FastAPI app itself is the backend service (not the gateway). The gateway is the edge/proxy in front of it (Worker or Caddy).

---

## 5) A–Z guide for a new developer (build this type of project)

### A. Prerequisites
- Node.js 20+, npm
- Python 3.12+
- Git
- A Supabase Postgres project (or local Postgres)
- Cloudflare account (for Worker deploy) / Render account (for backend)

### B. Get the code
```bash
git clone https://github.com/zemen-ethio/price3c-form.git
cd price3c-form
```

### C. Understand repo layout
- `frontend/` = Next.js UI + Cloudflare Worker proxy
- `backend/` = FastAPI API
- `docker/` = Caddy config
- `docker-compose.yml` = full local/VPS stack
- `render.yaml` = Render backend blueprint
- `.env.example` / `.env.production.example` = env templates

### D. Configure environment
Copy env template and set real values:
```bash
cp .env.example .env
```
Minimum required:
- `DATABASE_URL` (Supabase pooler URI; URL-encode password special chars like `@` -> `%40`)
- `SECRET_KEY` (long random)
- `ADMIN_BOOTSTRAP_EMAIL` / `ADMIN_BOOTSTRAP_PASSWORD`
- `NEXT_PUBLIC_API_BASE_URL` (`http://localhost:8000/api/v1` for local)

### E. Run backend locally
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```
Verify: `http://localhost:8000/api/health` -> `{"ok":true,...}`

### F. Run frontend locally
```bash
cd frontend
npm ci
npm run dev
```
Open `http://localhost:3000`.

### G. Verify auth bootstrap
- Login with `ADMIN_BOOTSTRAP_EMAIL` / `ADMIN_BOOTSTRAP_PASSWORD` via `/login?role=admin`.
- Or create merchant via signup endpoint/UI.

### H. Core data flow to implement/understand
1. **Signup/Login** (`/api/v1/auth/*`) -> session cookie.
2. **Create branch** (`/api/v1/merchant/branches`).
3. **Upload price file** (`/api/v1/ingestion/inspect` -> `preview` -> `publish`).
4. **Public feed/search** (`/api/v1/price3c/feed`, `/api/v1/public/search`) consumed by price site.

### I. Build frontend static export (for Worker deploy)
```bash
cd frontend
set NEXT_PUBLIC_API_BASE_URL=https://form.price3c.com/api/v1   # PowerShell: $env:NEXT_PUBLIC_API_BASE_URL="..."
npm run build
```
(`next.config.js` uses static export when `STATIC_EXPORT=1`; Cloudflare script uses `build:cloudflare`.)

### J. Deploy backend (Render)
- Create Render web service from `render.yaml` (root `backend`).
- Set env vars: `DATABASE_URL`, `SECRET_KEY`, `ADMIN_BOOTSTRAP_EMAIL`, `ADMIN_BOOTSTRAP_PASSWORD`, `CORS_ORIGINS`, `PUBLIC_BASE_URL`, `APP_ENV=production`.
- Use Supabase **pooler** URL (session mode 5432 recommended for SQLAlchemy). Example format:
  `postgresql://postgres.<ref>:<PASSWORD>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require`

### K. Deploy frontend/gateway (Cloudflare Worker)
- Set `frontend/wrangler.jsonc` `vars.BACKEND_ORIGIN` to Render backend URL.
- Deploy:
```bash
cd frontend
npm run build:cloudflare
npx wrangler deploy
```

### L. Connect the pieces
- Worker `BACKEND_ORIGIN` -> Render backend.
- Frontend `NEXT_PUBLIC_API_BASE_URL` -> `https://form.price3c.com/api/v1` (same domain, proxied).
- Backend `CORS_ORIGINS` includes `https://form.price3c.com`.
- Main price site uses feed: `https://form.price3c.com/api/v1/price3c/feed`.

### M. Production smoke test
```bash
curl https://price3c-form.onrender.com/api/health
curl https://form.price3c.com/api/health
curl https://form.price3c.com/api/v1/price3c/feed
```

### N. Troubleshooting (real issues seen)
- **`Name or service not known` (DB host):** bad `DATABASE_URL` host/ref. Fix env var.
- **`@` in DB password:** URL-encode as `%40`.
- **Schema mismatch on startup (`uuid` vs `varchar`):** DB has incompatible old schema. For a fresh project, reset `public` schema in Supabase, then redeploy.
- **Cloudflare “Variables cannot be added to a Worker that only has static assets”:** deploy as Worker+script (`wrangler deploy`) not static-assets-only; set `vars` in `wrangler.jsonc`.
- **Frontend calls localhost in prod:** rebuild with correct `NEXT_PUBLIC_API_BASE_URL`.

### O. Safe next improvements
- Add Alembic migrations (replace startup `create_all` for production evolution).
- Set cookie `secure=True` behind HTTPS-only production.
- Add structured logging/monitoring and rate-limit/WAF rules.
- Add CI deploy workflows (Render/Cloudflare) with env secrets.

---

## 6) Test data (copy/paste)

### A. Admin login (API)
Use the real bootstrap credentials from your Render env (`ADMIN_BOOTSTRAP_EMAIL` / `ADMIN_BOOTSTRAP_PASSWORD`).

```bash
curl -i -c cookies.txt -X POST https://form.price3c.com/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@price3c.com","password":"<ADMIN_BOOTSTRAP_PASSWORD>"}'
```

Check session:
```bash
curl -b cookies.txt https://form.price3c.com/api/v1/auth/me
```

### B. Merchant signup (API)
```bash
curl -X POST https://form.price3c.com/api/v1/auth/signup \
  -H "Content-Type: application/json" \
  -d '{
    "email":"merchant1@example.com",
    "password":"TestPass123!",
    "merchant_name":"Demo Mobile Store",
    "trade_license_no":"TL-123456"
  }'
```

Then login as merchant:
```bash
curl -i -c merchant-cookies.txt -X POST https://form.price3c.com/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"merchant1@example.com","password":"TestPass123!"}'
```

### C. Create a branch (merchant session)
```bash
curl -b merchant-cookies.txt -X POST https://form.price3c.com/api/v1/merchant/branches \
  -H "Content-Type: application/json" \
  -d '{
    "name":"Dubai Mall Branch",
    "emirate":"Dubai",
    "area":"Downtown"
  }'
```

### D. Sample CSV for ingestion (save as `sample-prices.csv`)
```csv
merchant_sku,display_name_en,display_name_ar,brand,category,regular_price_aed,promo_price_aed,vat_included,in_stock,gtin
SKU-IPH15P-256,Apple iPhone 15 Pro 256GB,ابل ايفون 15 برو 256,Apple,Mobile Phones,4299,3999,true,true,0194253812345
SKU-S24U-256,Samsung Galaxy S24 Ultra 256GB,سامسونج جالكسي اس 24 الترا 256,Samsung,Mobile Phones,4899,,true,true,0880601234567
SKU-PIX9-128,Google Pixel 9 128GB,جوجل بيكسل 9 128,Google,Mobile Phones,3299,3099,true,false,0012345678905
```

### E. Ingestion flow (merchant session)
Inspect file/columns:
```bash
curl -b merchant-cookies.txt -X POST https://form.price3c.com/api/v1/ingestion/inspect \
  -F "file=@sample-prices.csv"
```

Preview (map columns to canonical fields; adjust keys to match your inspect response):
```bash
curl -b merchant-cookies.txt -X POST https://form.price3c.com/api/v1/ingestion/preview \
  -H "Content-Type: application/json" \
  -d '{
    "branch_id":"<BRANCH_ID>",
    "vertical":"electronics",
    "mapping": {
      "merchant_sku":"merchant_sku",
      "display_name_en":"display_name_en",
      "display_name_ar":"display_name_ar",
      "brand":"brand",
      "category":"category",
      "regular_price_aed":"regular_price_aed",
      "promo_price_aed":"promo_price_aed",
      "vat_included":"vat_included",
      "in_stock":"in_stock",
      "gtin":"gtin"
    },
    "rows":[
      {"merchant_sku":"SKU-IPH15P-256","display_name_en":"Apple iPhone 15 Pro 256GB","display_name_ar":"ابل ايفون 15 برو 256","brand":"Apple","category":"Mobile Phones","regular_price_aed":4299,"promo_price_aed":3999,"vat_included":true,"in_stock":true,"gtin":"0194253812345"},
      {"merchant_sku":"SKU-S24U-256","display_name_en":"Samsung Galaxy S24 Ultra 256GB","display_name_ar":"سامسونج جالكسي اس 24 الترا 256","brand":"Samsung","category":"Mobile Phones","regular_price_aed":4899,"promo_price_aed":null,"vat_included":true,"in_stock":true,"gtin":"0880601234567"}
    ]
  }'
```

Publish (same payload shape used by your UI flow / preview result):
```bash
curl -b merchant-cookies.txt -X POST https://form.price3c.com/api/v1/ingestion/publish \
  -H "Content-Type: application/json" \
  -d '{
    "branch_id":"<BRANCH_ID>",
    "vertical":"electronics",
    "is_full_upload": false,
    "rows":[
      {"merchant_sku":"SKU-IPH15P-256","display_name_en":"Apple iPhone 15 Pro 256GB","brand":"Apple","category":"Mobile Phones","regular_price_aed":4299,"promo_price_aed":3999,"vat_included":true,"in_stock":true,"gtin":"0194253812345"}
    ]
  }'
```

> Note: exact inspect/preview/publish payload fields can vary slightly by implementation; if a call fails, use the browser Network tab on the Merchant page (it calls the same endpoints) and copy the request body shape.

### F. Public verification
```bash
curl "https://form.price3c.com/api/v1/price3c/feed"
curl "https://form.price3c.com/api/v1/public/search?q=iPhone"
```

Basket optimize sample:
```bash
curl -X POST https://form.price3c.com/api/v1/public/basket/optimize \
  -H "Content-Type: application/json" \
  -d '{"items":[{"query":"iPhone 15 Pro","qty":1},{"query":"Galaxy S24 Ultra","qty":1}]}'
```

---

## 7) Quick reference (current production values)
- Frontend/Worker domain: `https://form.price3c.com`
- Worker -> backend origin: `https://price3c-form.onrender.com`
- Backend health: `/api/health`
- Feed for main site: `/api/v1/price3c/feed`
- DB: Supabase Postgres (`qpzgbdomkbwoydtykzte`, ap-southeast-1, pooler host)