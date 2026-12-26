# Deploy form.price3c.com (Docker/VPS)

This project is a full-stack app (Next.js web + FastAPI API + Postgres + Redis + Caddy).
Recommended production hosting: a small VPS (Ubuntu) with Docker, then point `form.price3c.com` DNS to the VPS IP.

## 1) DNS (Cloudflare / your DNS provider)
Create an **A record**:
- Name/Host: `form`
- Value: `<YOUR_SERVER_PUBLIC_IP>`
- Proxy: DNS only (gray cloud) initially for Let's Encrypt HTTP challenge; you can enable proxy later if configured properly.

## 2) Server setup (Ubuntu)
```bash
# install Docker
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER
# re-login, then:
docker --version
docker compose version
```

## 3) Upload project to server
Copy the `final-website/` folder to the server (scp/rsync/git). Example:
```bash
rsync -avz ./final-website/ user@YOUR_SERVER_IP:/opt/form-price3c/
```

## 4) Configure production env
```bash
cd /opt/form-price3c
cp .env.production.example .env
nano .env
```
Set real values:
- `POSTGRES_PASSWORD` and the same password inside `DATABASE_URL`
- `SECRET_KEY` (long random)
- `ADMIN_BOOTSTRAP_EMAIL` / `ADMIN_BOOTSTRAP_PASSWORD` (strong)
- `SITE_ADDRESS=form.price3c.com`
- `PUBLIC_BASE_URL=https://form.price3c.com`
- `NEXT_PUBLIC_API_BASE_URL=https://form.price3c.com/api/v1`
- `CORS_ORIGINS=https://form.price3c.com,https://price3c.com,https://www.price3c.com`

## 5) Build and run
```bash
docker compose up -d --build
docker compose ps
docker compose logs -f caddy
```

## 6) Verify
- https://form.price3c.com (merchant portal UI)
- https://form.price3c.com/api/health
- https://form.price3c.com/api/v1/price3c/feed

## 7) Connect price3c.com to this live feed
On the main `price3c.com` frontend set:
```env
NEXT_PUBLIC_FEED_URL=https://form.price3c.com/api/v1/price3c/feed
```
(or `NEXT_PUBLIC_API_URL=https://form.price3c.com` if using the fallback rule).

## Notes / security
- Caddy will auto-issue HTTPS for `form.price3c.com` when DNS points to the server and ports 80/443 are open.
- Change all default passwords/secrets before go-live.
- This stack stores data in Docker volumes (`pgdata`, `redisdata`). Set up backups.
- For updates:
```bash
git pull   # or upload new files
docker compose up -d --build
```
