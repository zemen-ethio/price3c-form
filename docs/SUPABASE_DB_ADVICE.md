# Supabase / DB provider setup (form.price3c.com)

## Recommended architecture (best fit for this codebase)

Use **Supabase as the managed Postgres + Auth provider**, and keep the existing FastAPI ingestion service for business logic.

### Why this fits
- This project already uses a **Postgres relational model** (merchants, branches, offers, price history, ingestion runs, API usage). Supabase is Postgres, so migration is straightforward.
- **Supabase Auth** gives secure sign-in (email/password, magic link, OAuth, MFA options) for merchant/admin portals.
- You can host the FastAPI+Next app on a VPS/Render/Fly/Railway and point `DATABASE_URL` to Supabase Postgres.
- R2/Cloudflare Workers alone are not enough for this full-stack app without a rewrite.

## 1) Supabase Auth (already wired in web app)
Project: `https://qpzgbdomkbwoydtykzte.supabase.co`

Set these env vars (web):
```env
NEXT_PUBLIC_SUPABASE_URL=https://qpzgbdomkbwoydtykzte.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<YOUR_SUPABASE_ANON_KEY>
```

Then:
- In Supabase Dashboard -> Authentication -> URL Configuration, add:
  - Site URL: `https://form.price3c.com`
  - Redirect URLs: `https://form.price3c.com/login`, `https://form.price3c.com/merchant`, `https://form.price3c.com/admin`
- Enable Email provider (and confirm-email setting as you prefer).
- Create admin user and set role to `admin` in `profiles` / user app metadata.

The web app now:
- shows sign-in before `/merchant` and `/admin` (`/login`)
- uses Supabase Auth when env vars are set
- falls back to existing local API auth when Supabase env vars are not set
- has Next.js middleware gate for protected routes

## 2) Supabase Postgres as main DB (recommended)
In Supabase Dashboard -> Project Settings -> Database, copy the connection string and set:
```env
DATABASE_URL=postgresql+psycopg://postgres.<project-ref>:<PASSWORD>@aws-0-<region>.pooler.supabase.com:6543/postgres
```
(Use the correct Supabase pooler/direct connection string for your deployment.)

Also run `docs/supabase-setup.sql` in Supabase SQL Editor for:
- `profiles` (role/merchant status)
- auth trigger for new users
- `api_gateway_logs` (API/AI gateway middleware logging in Supabase Postgres)

## 3) "Middleware API / AI gateway" in Supabase Postgres
Recommended pattern:
- Keep ingestion API as FastAPI (or Supabase Edge Functions for lightweight routes).
- Log every gateway request to `public.api_gateway_logs` (table included in SQL).
- For AI gateway features (classification/extraction/routing), store:
  - request metadata, model, tokens, latency, status, merchant/branch context
  - prompt/routing config in a `gateway_routes` table (can be added next)
- Use Supabase Postgres as the source of truth for gateway config + logs.

If you want Cloudflare-style AI gateway behavior with Supabase:
- Frontend/server calls a small gateway endpoint (FastAPI or Edge Function)
- gateway authenticates Supabase JWT
- gateway applies rate limits/routing/model policy
- gateway logs to `api_gateway_logs` in Supabase Postgres
- gateway forwards to model/provider

## 4) What I recommend for full stack
**Recommended (production, low rewrite):**
- Frontend/API/Worker: Docker on VPS (or Render/Fly)
- DB: Supabase Postgres
- Auth: Supabase Auth
- Files (optional later): Supabase Storage or Cloudflare R2
- DNS/CDN/WAF: Cloudflare in front of `form.price3c.com`

**Not recommended as-is:** Cloudflare Worker + R2 only (would require major rewrite of FastAPI + Postgres + Redis + Next runtime).

## 5) Next implementation step (if you want me to do it)
1. Connect this app to Supabase Postgres (`DATABASE_URL`) and run migrations.
2. Add FastAPI JWT verification for Supabase tokens (so API also trusts Supabase Auth).
3. Add `/api/gateway/log` middleware and `api_gateway_logs` writes.
4. Deploy on VPS + Cloudflare DNS for `form.price3c.com`.
