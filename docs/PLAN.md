# UAE PriceCompare — Phase 0 Plan (draft, awaiting approval)

## 1) Repo audit (what exists now)

**Workspace root:** `D:\PROJECT\Active-project\Personal -projects\Livemereja\project\UAEPRICE SOP\Best SOP`
**Git repo:** no (`.git` not present)
**Application code:** none found (no `apps/`, `agent/`, `docker-compose.yml`, `package.json`, `pyproject.toml`, `alembic/`, tests, or CI).

### Files present (SOP pack, currently in workspace root, not `docs/sop/`)
- Core SOPs (md): `UAE_Price_Comparison_SOP (1).md` (master), `UAE_PriceCompare_Merchant_Portal_Starter (1).md`, `UAE_PriceCompare_POS_AutoSync_Agent.md`, `UAE_PriceCompare_Smart_Basket_Engine.md`, `UAE_PriceCompare_WhatsApp_Lead_Engine.md`, `UAE_PriceCompare_Merchant_Benchmark_Module.md`, `UAE_PriceCompare_API_Monetization_and_Billing.md`, `UAE_PriceCompare_Production_and_Objection_Playbook.md`.
- Supporting docs (pdf/html/png): proposal/SOP, deployment/pitch checklist, financial projection, bilingual NDA (2 identical copies), QR image.
- Sample data (6 CSVs, the acceptance-test inputs): `sample_uae_supermarket_pos.csv`, `competitor_B_supermarket_pos.csv`, `sample_uae_auto_parts.csv`, `competitor_B_auto_parts.csv`, `sample_uae_kitchen_appliances.csv`, `competitor_B_kitchen_appliances.csv`.

### Notes on SOP pack
- `docs/sop/` does **not** exist; SOPs are at root. I will not move/delete them without approval (they may be referenced externally). Plan assumes these are the authoritative SOP inputs; I can copy them into `docs/sop/` as read-only reference if you want.
- Duplicate files: `UAE_PriceCompare_Merchant_Portal_Starter.md` and `(1)` are byte-identical; two NDA PDFs are identical.
- SOP code is explicitly **demo-grade** (per instructions). I will not copy it as-is; I will re-implement against the defect list below.

### Existing live site / twice-daily scraper
- **Not found in this workspace.** The instruction says a live site and twice-daily price scraper may already exist. I cannot audit or preserve them without access to their code/deploy location.
- **Action required (see Open Questions):** confirm whether their code is in another repo/path/server. I will not replace or break any live system until I know what it is.

## 2) Product scope (from instructions + SOPs)

- **Public site:** search/compare by English/Arabic name, barcode, part number; filter by vertical + Emirate; show "last verified" on every price; promo badge; Smart Basket; price-drop alerts by email; WhatsApp store button. Mobile-first, full EN/AR RTL.
- **Verticals:** supermarket, auto_parts, kitchen_appliances. `services` supported in schema but tab hidden until real data exists.
- **Merchant portal:** signup, trade-license upload, admin approval, CSV/XLSX upload with saved column mapping, preview before publish, manual price edit, sync history, benchmark dashboard, lead wallet.
- **Admin:** approve merchants, review match + price-anomaly queues, issue/revoke API keys, record top-ups, monitor feeds.
- **Ingestion (one pipeline):** portal upload, REST push (ERP), Windows folder agent, later Shopify/Woo connectors + managed SFTP.
- **Revenue:** Merchant Pro AED 599/mo after 30-day pilot; sponsored slots AED 450/week (labeled "Sponsored", never affects price ranking); data API plans; pay-per-lead AED 3.00; affiliate links.
- **Payments:** manual first (bank transfer / `PAYMENT_LINK_URL`), admin-confirmed. No gateway integration without asking.
- **Web collection:** last phase, every source OFF by default; admin-recorded terms/robots/legal review or written permission required; honest crawler ID, 1 req/2-5s/domain, stop on blocks; no CAPTCHA/stealth/proxy bypass.

## 3) Non-negotiable constraints / defect fixes (each gets a regression test)

### Security
1. **AuthZ on merchant endpoints.** No `merchant_id` from body/query for privileged actions. Derive merchant/branch from session or API key; role-check admin/merchant. Ownership enforced on upload, benchmark, wallet, manual edit, sync history.
2. **No hardcoded admin secret.** Admin accounts in DB with 2FA (TOTP). Secrets from env; app refuses to start on default/weak secret values.
3. **CORS locked down.** Allow only configured own origins (`PUBLIC_BASE_URL` / explicit allowlist). No `*`.
4. **Upload hardening.** Max size, allowed MIME/extensions, row-count cap, parse timeout; CSV/XLSX only. Neutralize spreadsheet formula injection on any export (`= + - @ \t \r` prefixing/quoting). Reject/ignore dangerous macros; use safe parsers.
5. **WhatsApp redirect is server-trusted only.** Accept only `offer_id` (signed/opaque id). Look up merchant/branch/item/price server-side. Rate limit, bot filtering, dedup per visitor+offer for 24h using real client IP from trusted proxy (`X-Forwarded-For` handling only behind trusted Caddy). Never trust price/item/merchant/phone from URL.
6. **Wallet atomicity.** PostgreSQL row lock (`SELECT ... FOR UPDATE`) + unique dedup constraint/ledger idempotency key. Hide WhatsApp/pay-per-lead button when balance < CPL; never show shopper a billing error. Record ledger entry in same transaction.

### Correctness
7. **No hardcoded merchant/branch.** Portal/agent/API bind to authenticated merchant + selected/assigned branch; two stores remain separate.
8. **Barcode/SKU as text.** Read spreadsheets with string dtypes (`dtype=str`/converters), preserve leading zeros. GTIN check-digit invalid => warning flag, row not rejected (but recorded).
9. **Agent config valid JSON + Windows paths.** Sample config uses escaped backslashes / forward slashes; config schema validated.
10. **Agent robust & authenticated.** Per-branch revocable API key (hashed server-side). Resolve config/state/log paths relative to executable. Debounce FS events, dedup by content hash, queue while offline with retry/backoff, run as Windows service (documented; service wrapper/script). No duplicate upload on create+modify.
11. **Smart Basket correctness.** Compare only baskets with same item coverage. If no single store has everything: say so, show split, show **no savings figure**. Default max 2 stores; recommend split only above user's minimum saving. Exclude missing-item "wins".
12. **Benchmark privacy/correctness.** Exclude own price from market figures; count one price per competing merchant; show min/avg/max only when >=3 other merchants sell the item. Filter by branch Emirate by default.
13. **No in-memory catalog.** PostgreSQL is source of truth. Redis only for rate counters, dedup keys, cache, queues.
14. **Compose/deploy complete.** web + api + worker + db + redis + caddy. API Dockerfile. Caddy proxies to service names (not 127.0.0.1 inside container). HTTPS via Caddy. Redis volume. Healthchecks. Env-driven config.

### Privacy & trust
15. **Data minimization is real.** Read headers, keep only mapped allow-listed columns; warn on cost/margin-like headers; never store/publish unmapped columns. Delete raw uploaded files after processing (configurable short retention for debug, default delete). Agent strips unmapped columns before upload.
16. **No fake trust signals.** No invented retailer/branch counts, logos, partnerships. Demo data labeled "Pilot preview".

## 4) Proposed architecture

### Monorepo layout
```
/apps/web        Next.js (TS, Tailwind, next-intl or equivalent) - public + merchant + admin
/apps/api        FastAPI (Py3.12) - REST API, auth, ingestion, search, basket, leads, billing
/apps/worker     arq worker - file processing, alerts, schedules, cleanup
/agent           Windows folder-sync agent (Python, packaged to exe) + config sample
/packages/shared (optional) shared schemas/types/constants (keep minimal)
/db              migrations (Alembic) + SQL seeds/reference
/docs            PLAN/PROGRESS/DECISIONS/runbooks/API docs
/docker          Dockerfiles, Caddyfile
/.github/workflows CI
docker-compose.yml
.env.example
```

### Runtime (docker-compose, one command)
- `caddy` (HTTPS, reverse proxy; HTTP local dev mode) -> routes `/` to web, `/api` to api.
- `web` (Next.js) - server-side fetches to api via internal URL.
- `postgres` (16 + pg_trgm) - persistent volume.
- `redis` (7) - persistent volume (AOF optional) for queue/rate/dedup only.
- `api` (FastAPI/uvicorn) - stateless.
- `worker` (arq) - consumes Redis queue.

### Key design choices (simple, defensible)
- **Search:** PostgreSQL `pg_trgm` + normalized identifiers + btree indexes first; measure. Add Meilisearch only if p95 search latency > 500ms at 100k offers (phase 7 gate).
- **Auth:** server-side sessions (httpOnly, secure cookies) for web portal/admin; JWT not required. 2FA TOTP for admin (and optional for merchants). API keys for REST push + data API (hashed, prefix for lookup). Agent uses branch-scoped ingest key.
- **Ingestion pipeline:** upload -> store temp file (short-lived) -> parse headers -> map/validate (allow-list) -> staging_rows -> validation report + preview -> publish transaction (upsert offers, append price_history/audit_log, create ingestion_run) -> delete raw file. Same publish core used by portal, REST push, agent, future connectors.
- **Money:** `NUMERIC(10,2)` in DB; `Decimal` in Python; integer fils only where helpful internally; never float.
- **Matching:** deterministic first (GTIN global; OEM/model scoped to brand; merchant SKU scoped to merchant). Fuzzy name suggestions via `rapidfuzz` into `match_reviews` queue; never auto-merge on name alone when pack size/unit differs.
- **Observability:** structured JSON logs, request ids, health/readiness endpoints, job metrics, stale-feed/failed-job alerts (email/log + admin view).

## 5) Data model (PostgreSQL)

Core tables (all with timestamps, UUID/ULID ids where appropriate):
- `merchants` (legal name, trade_license_no, status pending/approved/rejected/suspended, verticals, contact, plan, created_by).
- `merchant_branches` (merchant_id, name, emirate, area, lat/lng, geo, is_active).
- `users` (email, phone, password_hash, status, 2fa_secret_encrypted, last_login).
- `roles` / `user_roles` (admin, merchant_admin, merchant_editor, merchant_viewer).
- `merchant_users` (user_id, merchant_id, role scope).
- `products` (canonical name en/ar, brand, category, vertical, pack_size, unit, canonical attrs, status).
- `product_identifiers` (product_id, type=GTIN|OEM_PART|MODEL_SKU|MERCHANT_SKU|SERVICE_CODE, value_text, brand_scope nullable, merchant_scope nullable, is_primary, check_digit_valid). Unique constraints per scope rules.
- `offers` (branch_id, product_id, merchant_sku_text, display_name_en/ar, regular_price_aed, promo_price_aed, currency=AED, vat_included=true, in_stock, source, last_verified_at, stale_after_at, ingestion_run_id). Unique (branch_id, product_id).
- `price_history` (offer_id/branch+product, regular, promo, effective, changed_at, ingestion_run_id, source). Append-only.
- `ingestion_runs` (merchant_id, branch_id, source, status, file_name/hash, row counts, errors, confirmed_full_upload bool).
- `staging_rows` (ingestion_run_id, row_num, raw_mapped_json, normalized_json, status, error/warning codes).
- `column_maps` (merchant_id, branch_id nullable, vertical, mapping json, header_signature).
- `match_reviews` (candidate product/identifier, confidence, reason, status, reviewer, resolution).
- `api_keys` (owner_type merchant/external_client, owner_id, name, prefix, hash, plan, scopes, rate/min, monthly_quota, active, last_used_at).
- `wallet_ledger` (merchant_id, type topup/debit/refund/adjustment, amount_aed, balance_after, ref_type, ref_id, idempotency_key unique, admin_user_id). Append-only.
- `leads` (offer_id, merchant_id, branch_id, product_id, channel whatsapp, cpl_aed, status billed/deduped/rejected, visitor_dedup_hash, ip_hash, created_at, ledger_id). Unique dedup key (merchant_id, offer_id, visitor_dedup_hash, day/window).
- `alerts` (user/email, product_id, emirate/area, target_price, active, verified).
- `audit_log` (actor_type/id, action, entity_type/id, before/after json, ip, created_at). Append-only.
- `source_permissions` (source name/domain, terms_checked_at, robots_checked_at, legal_review_ref/permission_ref, enabled, reviewer). For web collection gate.
- `sponsored_slots` (merchant_id, vertical/emirate, start/end, label, amount_aed, active) — display-only, never ranking.

Indexes: pg_trgm on product names; btree on identifiers/value_text; offers by branch/product/updated; price_history by product/time; leads dedup unique.

## 6) API surface (v1, draft)

Public:
- `GET /api/v1/search?q=&barcode=&part_number=&vertical=&emirate=&page=`
- `GET /api/v1/products/{id}` (comparison view)
- `GET /api/v1/offers/{id}` (for WhatsApp redirect lookup context, internal/server use)
- `POST /api/v1/basket/optimize`
- `POST /api/v1/alerts` / confirm/unsubscribe
- `GET /api/v1/leads/whatsapp/{offer_id}` (server-side lookup + dedup + atomic debit + 302)

Auth/merchant portal:
- `POST /api/v1/auth/signup|login|logout|2fa/setup|2fa/verify`
- `GET/PUT /api/v1/me`
- `POST /api/v1/merchant/branches`
- `POST /api/v1/ingestion/inspect` (headers/sample, allow-listed only)
- `POST /api/v1/ingestion/preview` (mapped+validated staging, no publish)
- `POST /api/v1/ingestion/publish` (transactional)
- `GET /api/v1/ingestion/runs`
- `GET/PUT /api/v1/merchant/column-maps`
- `GET /api/v1/merchant/benchmark` (authZ, privacy rules)
- `GET /api/v1/merchant/wallet` / leads history
- `PATCH /api/v1/merchant/offers/{id}` (manual price edit, audited)

Admin:
- `POST /api/v1/admin/merchants/{id}/approve|reject`
- `GET/POST /api/v1/admin/match-reviews`
- `GET/POST /api/v1/admin/anomalies`
- `POST /api/v1/admin/api-keys` / revoke
- `POST /api/v1/admin/wallet/topups` (manual confirmation)
- `GET /api/v1/admin/feeds` / source permissions

Data API (external, `X-API-Key`):
- `GET /api/v1/commercial/products` / `compare` / `arbitrage-deals` / `usage`

Ingest API (agent/ERP, branch key):
- `POST /api/v1/ingest/push` (idempotent by content hash + run key)

## 7) Phase plan & acceptance gates

### Phase 0 — Plan (this)
- Deliver: repo audit, this `docs/PLAN.md`, open questions. **Stop for approval.**

### Phase 1 — Foundation
- Scaffold monorepo, Docker Compose (web/api/worker/db/redis/caddy), env validation (fail on default secrets), Postgres + Alembic migrations, base models, auth (sessions, RBAC), 2FA for admin, Caddy HTTPS/local config, CI (lint/test/build).
- Tests: compose up from clean clone; migration up/down; auth/RBAC; startup fails on default secret.
- Gate: `docker compose up --build` works; CI green.

### Phase 2 — Ingestion & portal
- Portal: signup/license upload/admin approval, branch management, CSV/XLSX inspect/map/preview/publish, manual edit, sync history.
- Pipeline: string-typed parsing, allow-list columns, formula-injection neutralization, staging+validation, GTIN warning, >50% move held for review, full-upload out-of-stock only after confirm, delta updates only sent items, raw file cleanup.
- Tests: all 6 SOP CSVs publish (10 items each supermarket file, 8 each auto/kitchen file). Two stores separate. Re-upload unchanged = no-op. Merchant A cannot read/write Merchant B.
- Gate: acceptance tests pass with command output.

### Phase 3 — Public search & Smart Basket
- Public search (EN/AR/name/barcode/part no), filters vertical+Emirate, last-verified/stale/promo labels, product compare view.
- Smart Basket API+UI per spec.
- Tests: load sample+competitor supermarket as Store A/B in Sharjah. Basket milk 6291003011234 x2, water 6291003024567 x3, rice 8901058851234 x1, oil 6294003539012 x2, tea 6291100128765 x1 => A=122.15, B=121.80, split=118.35, saving=3.45. min_saving 5.00 => recommend B only; min_saving 3.00 => recommend split.
- Gate: pass.

### Phase 4 — Matching, benchmark & admin
- Identifier normalization/matching rules, fuzzy suggestions to review queue (no auto-merge on name when pack/unit differs). Admin queues (match/anomaly). Benchmark dashboard with privacy rules.
- Tests: review queue works; benchmark hides figures below 3 competitors; own price excluded; one price per competing merchant.

### Phase 5 — Agent & REST push
- Windows agent: valid config, creds, path resolution, debounce, content-hash dedup, offline queue, service mode, strips unmapped columns. REST push endpoint with branch key.
- Tests: dropping CSV in watched folder updates site within 1 minute; survives offline + restart.

### Phase 6 — Monetization
- Manual payment confirmation/top-up, wallet ledger, atomic WhatsApp lead redirect (offer_id only), API keys/hash/quota/rate limits, usage endpoint, arbitrage deals feed, sponsored slots (labeled, no ranking change).
- Tests: concurrent lead clicks never overdraw or double-bill; API limits/quotas enforced.

### Phase 7 — Hardening & launch
- Backups + tested restore, structured logs, health checks, stale-feed/failed-job alerts, load test (search p95 < 500ms @ 100k offers), 100k-row upload processed in background, deploy/rollback guide.
- Gate: runbooks + evidence.

### Phase 8 — Web collection (only with approved sources)
- Admin source-permission records; disabled by default; compliant fetcher; same staging/validation pipeline. No bypass capabilities.

## 8) Testing strategy

- **Unit:** money/decimal parsing, GTIN check digit, identifier normalization, smart-basket optimizer, benchmark aggregation, formula-injection sanitizer, authZ guards, rate-limit/quota logic.
- **Integration (API + real Postgres/Redis via compose):** ingestion publish, dedup/no-op reupload, atomic wallet/lead concurrency, RBAC/tenant isolation, search filters.
- **E2E/smoke:** portal upload flow, public search, basket, WhatsApp redirect, agent-to-API.
- **Regression:** one test per listed defect (16).
- **Perf:** seed 100k offers for search p95; 100k-row upload background job.
- **CI:** lint (ruff + eslint), typecheck, unit+integration tests, build.

## 9) Risks / notes

- No existing code/live-scraper source in repo: risk of divergence with live system.
- Arabic/RTL quality needs real review; I will implement i18n/RTL scaffolding and Arabic strings for core flows.
- Meilisearch only if pg_trgm misses perf gate.
- Windows service packaging (agent) needs a Windows environment to fully validate `.exe`/service install; I can implement + provide install script and test core agent logic on this machine.
- Payments manual by design; no gateway.

## 10) Open questions (need your answer before/ during build)

1. **Live site / twice-daily scraper:** where is the existing code and deployment (repo URL/path/server)? Should this new build replace it, run beside it, or migrate it? I must not break it blindly.
2. **Domain / base URL:** what is `PUBLIC_BASE_URL` for production (e.g. `https://uaeprices.livemereja.uk` as in SOPs)? Any staging URL?
3. **Hosting target:** confirm UAE region/provider (AWS `me-central-1` preferred per instructions?) and whether you will provide a VPS/credentials, or should I only deliver deploy-ready compose + runbook?
4. **Payments:** what `PAYMENT_LINK_URL` / bank-transfer instructions should the portal show (placeholder ok for now)?
5. **Email delivery for price-drop alerts:** which provider/SMTP creds will be used in prod? (I can implement provider-agnostic SMTP/Resend adapter; need choice for env.)
6. **SOP location:** may I copy the SOP files into `docs/sop/` for the expected structure (leaving originals in place), or leave as-is?
7. **Branding/legal:** confirm display name "UAE PriceCompare / Resonwave Technology" and any logo/assets to use (I will avoid invented trust logos).

If you don't answer #2-#7 now, I will proceed with safe env placeholders and record defaults in `docs/DECISIONS.md`. **#1 (existing live site/scraper) is blocking for any migration/replacement decision.**

## 11) Deliverable for approval

If you approve this plan, I will start **Phase 1 (Foundation)** on a new scaffold in this workspace (without touching existing SOP files), then proceed phase-by-phase with passing tests and real command output.
