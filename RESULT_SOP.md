# Price3C Result SOP (Final) — Merchant Price Uploads -> Live price3c.com Feed

Date: 2026-12-26
Workspace: `D:\PROJECT\Active-project\Personal -projects\price3c\price3c-form`

## 1) Objective (what you asked for)
Build/clean a dashboard/form where supermarkets/retailers upload their latest product/price list (from POS/barcode-reader daily export), convert/store it safely, and use it as a live JSON feed for the main project `price3c.com` — supporting 12+ retail chains and 127+ stores, with easy addition of new chains/stores.

## 2) What was done (clean + integration)

### A. Cleaned final package
- Created clean folder: `price3c-form/final-website/` (original `Best SOP/` left untouched).
- Copied only needed project files:
  - `apps/api` (FastAPI backend)
  - `apps/web` (Next.js merchant/admin dashboard)
  - `docker/`, `docker-compose.yml`, `.github/workflows/ci.yml`, `docs/`, `scripts/`, `.env.example`, `.gitignore`, `README.md`
- Removed junk/sensitive/local artifacts from the final copy:
  - `.env` files, local DBs (`*.db`), `__pycache__`, `.next`, `node_modules`, `.venv`, temp scripts (`_tmp_*`), duplicate `(1)` docs.

### B. Added live feed for price3c.com (the key connector)
File changed: `price3c-form/final-website/apps/api/app/routers/public.py`

Added endpoints:
- `GET /api/v1/price3c/feed`
- `GET /api/v1/price3c/feed.json`

What the feed does:
- Reads live approved in-stock offers from DB (merchant + branch + product + offer).
- Groups by product (`compare_key` = universal product ID/barcode when available, else product ID).
- Returns `comparisons[]` where each product contains `offers[]` from ALL stores/branches (so Lulu, Carrefour, etc. appear under the same product).
- Includes fields price3c frontend expects: `store`, `branch`, `emirate`, `latest_price`, `was_price`, `updated_at_utc`, `lowest/highest`, `best_*`, etc.
- Supports filters: `q`, `barcode`, `part_number`, `vertical`, `emirate`, `merchant`, `limit_products`.
- Updates automatically whenever a merchant publishes a new upload (no manual JSON editing).

### C. Improved merchant upload UX for real operations
File changed: `price3c-form/final-website/apps/web/src/app/merchant/page.tsx`
- Added **"Full price list"** checkbox (sends `confirm_full_upload=true/false`).
- Added on-screen note showing live feed URL: `/api/v1/price3c/feed`.

### D. Connected price3c.com frontend to the live feed
File changed: `price3c/final-website/frontend/src/lib/api.ts`
- Feed loader now uses:
  1. `NEXT_PUBLIC_FEED_URL` (if set), else
  2. `${NEXT_PUBLIC_API_URL}/api/v1/price3c/feed` (if set), else
  3. legacy `/uae_price_comparison.json` fallback
- This means price3c.com can read live merchant-published prices from the form API.

### E. Added POS auto-sync template
File added: `price3c-form/final-website/scripts/sync-pos-export.ps1`
- Windows/Task Scheduler script template to login and POST POS CSV/XLSX export to `/api/v1/ingestion/publish`.

### F. Validation performed
- Python compile check passed:
  - `apps/api/app/routers/public.py` ✅
  - `apps/api/app/routers/ingestion.py` ✅

## 3) How it works (end-to-end)

### Actors
- **Retail chain admin (e.g. Lulu)**: owns merchant account
- **Branch/store user/operator**: uploads branch price list
- **Platform admin (you)**: approves merchants, monitors quality
- **price3c.com**: reads live JSON feed and displays prices

### Data flow
1. Merchant signs up/logs in on form portal (merchant dashboard).
2. Admin approves merchant.
3. Merchant creates branches (one per physical store / emirate / location). This scales to 127+ stores.
4. Each branch uploads latest POS/barcode export (CSV/XLSX) and maps columns.
5. API validates + normalizes rows and upserts:
   - `Product` + `ProductIdentifier` (barcode/part no/SKU)
   - `Offer` (price per merchant + branch + product)
   - `PriceHistory` + audit/log records on changes
6. `GET /api/v1/price3c/feed` returns the latest grouped JSON.
7. `price3c.com` frontend fetches that feed and shows products/stores/prices.

### Why this supports 12+ chains and 127+ stores
- The model is hierarchical: **Merchant (chain) -> Branches (stores) -> Offers (prices)**.
- Each upload is scoped to a specific merchant branch.
- Same product (same barcode/universal ID) is grouped into one comparison with multiple store offers.
- Adding a new chain/store requires **no code change**:
  - create merchant (chain)
  - create branch(es) (stores)
  - upload/push prices

## 4) How Lulu (example) updates and feeds price3c.com live

### One-time setup (Lulu)
1. Create merchant account: "Lulu Hypermarket" (or exact chain name).
2. Admin approves Lulu.
3. Create branches for each store (127+ total possible across all chains), e.g.:
   - Lulu - Al Barsha (Dubai)
   - Lulu - Mushrif Mall (Abu Dhabi)
   - Lulu - Al Wahda (Sharjah) etc.
4. Save each Branch ID (used for automation/API).

### Daily/real-time updates (per branch)
- Export latest item/price list from POS/barcode DB as CSV/XLSX.
- Upload in merchant portal (or auto-sync script/API).
- Publish.
- The feed `/api/v1/price3c/feed` immediately reflects new prices.

### Result on price3c.com
- A product sold by Lulu and Carrefour appears once as a product card/comparison, with both store offers listed.
- Users can compare Lulu vs other chains/store branches by price/emirate.

## 5) How to make it automated from client POS barcode DB -> form.price3c.com -> price3c.com

### Recommended production setup
- **form.price3c.com** = merchant portal + ingestion API (this project)
- **price3c.com** = main comparison site (reads feed from form API)
- Use PostgreSQL (docker-compose) + HTTPS + real secrets + backups

### Automation options (choose per client)

#### Option A (fastest rollout): Scheduled POS export + auto upload (recommended first)
1. On client POS server, schedule an export query/job (every 15/30/60 min or daily) to CSV/XLSX.
2. Run `scripts/sync-pos-export.ps1` via Windows Task Scheduler.
3. Script logs in and calls `POST /api/v1/ingestion/publish`.
4. price3c.com reads updated `/api/v1/price3c/feed`.

Best when: client can export files easily (most POS systems can).

#### Option B: Direct API push from POS middleware (real-time)
1. Client POS middleware sends mapped rows/file to form API on price change or batch interval.
2. Use merchant API key auth (recommended enhancement) + branch-scoped endpoint.
3. Publish/update offers immediately.

Best when: client IT can call APIs.

#### Option C: Small on-prem sync agent (most robust)
1. Install a small agent near POS DB.
2. Agent reads barcode/price changes (incremental query / change log / scheduled full snapshot).
3. Agent pushes to form API with retry/backoff + logging.
4. Agent reports status/last sync.

Best when: you need "hands-off" automation across many chains.

### Important implementation note (current state)
- The **upload/publish API is implemented** and works for manual/automated file posting.
- For full unattended production automation, add a dedicated **merchant API-key ingestion endpoint** (or token-based machine auth) so scripts/agents don’t depend on browser-session login. (Current script template uses login + upload; OK for pilot.)

## 6) Upgrade path for more retail chains/stores (easy scaling)

### Add a new retail chain
- Admin/ops creates merchant account (name, license, contact)
- Approves merchant
- No code changes

### Add new stores/branches (127+ and beyond)
- Merchant creates a branch per store (name + emirate + area)
- Each branch gets its own upload/sync
- No code changes

### Add new product categories/verticals
- Existing support: `SUPERMARKET`, `AUTO_PARTS`, `KITCHEN_APPLIANCES`
- Add more verticals by extending enum/options and mapping templates (small config/UI change)

## 7) Go-live checklist (must do before production)
- Deploy `final-website` API+Web on server (Docker/Postgres/Redis/Caddy) with HTTPS.
- Set strong secrets in `.env` (no defaults), enable admin 2FA policy.
- Set `CORS_ORIGINS` to include `https://price3c.com` and form domain.
- Set `NEXT_PUBLIC_FEED_URL` (or `NEXT_PUBLIC_API_URL`) on price3c.com frontend to the form API feed.
- Create real merchant/branch accounts for all 12+ chains and 127+ stores.
- Standardize POS export templates per chain (barcode, name, brand, regular price, promo price).
- Test one chain end-to-end (upload -> feed -> price3c.com display).
- Enable monitoring/backups/rate limits.

## 8) Files changed/added in this implementation pass
- `price3c-form/final-website/apps/api/app/routers/public.py` (added price3c live feed endpoint + helpers)
- `price3c-form/final-website/apps/web/src/app/merchant/page.tsx` (full-upload checkbox + feed note)
- `price3c-form/final-website/scripts/sync-pos-export.ps1` (POS auto-sync template)
- `price3c/final-website/frontend/src/lib/api.ts` (price3c frontend now reads live feed URL/env)
- `price3c-form/final-website/README.md` (clean project readme)
- `price3c-form/final-website/RESULT_SOP.md` (this SOP)

## 9) Quick test (local)
1. Start form API + web (`final-website` project).
2. Login as merchant, create branch, upload sample CSV, publish.
3. Open: `http://localhost:8000/api/v1/price3c/feed` (should return JSON with comparisons/offers).
4. Run price3c frontend with `NEXT_PUBLIC_FEED_URL=http://localhost:8000/api/v1/price3c/feed`.
5. Search product on price3c.com UI and confirm updated store/price appears.
