# Decisions

## D-001 — Sandbox-first localhost deployment (2026-05-13)
- **Decision:** Target local sandbox (`localhost`) as the first runnable environment. No live/functional app exists for this project idea; there is nothing to migrate or preserve.
- **Impact:** Docker Compose will be the primary "one command" entrypoint. Caddy will serve localhost (local/internal TLS or plain HTTP for dev) via env; production UAE hosting config will be kept as documented/env-driven, not activated.
- **Status:** confirmed by user.

## D-002 — SOP pack location (2026-05-13)
- **Decision:** Copy SOP/data files into `docs/sop/` (expected structure) while leaving originals in place at workspace root (non-destructive).
- **Status:** assumed safe; can be reverted.

## D-003 — Default placeholders (pending confirmation)
- `PUBLIC_BASE_URL`: default `http://localhost` for sandbox; production value TBD.
- `PAYMENT_LINK_URL`: placeholder until provided.
- Email alerts: provider-agnostic adapter; SMTP/env-configured, disabled by default in sandbox.
- Branding: "UAE PriceCompare / Resonwave Technology" text only; no logos/partnership claims unless real.
