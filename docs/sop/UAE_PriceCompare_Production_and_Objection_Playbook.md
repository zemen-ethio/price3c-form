# UAE PriceCompare — Production Database Schema, Docker Deployment & Retailer Objection Playbook

This final production package upgrades your demo into a scalable, UAE-hosted production system (`PostgreSQL + Redis + FastAPI + Docker + Nginx`) and gives you field-tested responses to common retailer objections in Sharjah and across the UAE.

---

## 1. Production PostgreSQL Schema (`database/schema.sql`)

Replaces the in-memory demo list with a normalized, multi-vertical relational database supporting price history tracking, branch locations across all 7 Emirates, and saved merchant column mappings.

```sql
-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Retail Merchants (Parent Brands)
CREATE TABLE merchants (
    merchant_id VARCHAR(32) PRIMARY KEY,
    merchant_name VARCHAR(255) NOT NULL,
    trade_license_no VARCHAR(100),
    vertical VARCHAR(50) NOT NULL CHECK (vertical IN ('SUPERMARKET', 'AUTO_RETAIL', 'KITCHEN_APPLIANCES', 'SERVICES')),
    api_key_hash VARCHAR(255) NOT NULL,
    saved_column_map JSONB,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Physical Store Branches Across the 7 Emirates
CREATE TABLE merchant_branches (
    branch_id VARCHAR(32) PRIMARY KEY,
    merchant_id VARCHAR(32) REFERENCES merchants(merchant_id) ON DELETE CASCADE,
    branch_name VARCHAR(255) NOT NULL,
    emirate VARCHAR(50) NOT NULL CHECK (emirate IN ('Dubai', 'Abu Dhabi', 'Sharjah', 'Ajman', 'Ras Al Khaimah', 'Fujairah', 'Umm Al Quwain')),
    area_district VARCHAR(120),
    latitude DECIMAL(9,6),
    longitude DECIMAL(9,6),
    last_synced_at TIMESTAMPTZ
);

-- 3. Master Universal Product Catalog (Deduplicated by Barcode / OEM Part / Model SKU)
CREATE TABLE master_products (
    universal_id VARCHAR(100) PRIMARY KEY,
    id_type VARCHAR(30) NOT NULL CHECK (id_type IN ('EAN_UPC', 'OEM_PART_NO', 'BRAND_MODEL_SKU', 'SERVICE_CODE')),
    vertical VARCHAR(50) NOT NULL,
    brand VARCHAR(120),
    canonical_name_en VARCHAR(255) NOT NULL,
    canonical_name_ar VARCHAR(255),
    category VARCHAR(100),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. Live Branch Prices (Upserted on every CSV, SFTP, or API sync)
CREATE TABLE live_branch_prices (
    branch_id VARCHAR(32) REFERENCES merchant_branches(branch_id) ON DELETE CASCADE,
    universal_id VARCHAR(100) REFERENCES master_products(universal_id) ON DELETE CASCADE,
    merchant_item_name_en VARCHAR(255) NOT NULL,
    merchant_item_name_ar VARCHAR(255),
    regular_price_aed NUMERIC(10, 2) NOT NULL CHECK (regular_price_aed > 0),
    promo_price_aed NUMERIC(10, 2),
    vat_included BOOLEAN DEFAULT TRUE,
    in_stock BOOLEAN DEFAULT TRUE,
    synced_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (branch_id, universal_id)
);

-- Fast indexes for consumer search & Smart Basket queries
CREATE INDEX idx_prices_universal_id ON live_branch_prices(universal_id);
CREATE INDEX idx_branches_emirate ON merchant_branches(emirate);
CREATE INDEX idx_products_vertical ON master_products(vertical);

-- 5. Historical Price Log (Powers "30-Day Price Drop Alerts" & Merchant Trend Charts)
CREATE TABLE price_history_log (
    log_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    branch_id VARCHAR(32) NOT NULL,
    universal_id VARCHAR(100) NOT NULL,
    recorded_price_aed NUMERIC(10, 2) NOT NULL,
    recorded_at TIMESTAMPTZ DEFAULT NOW()
);
```

---

## 2. Production Docker & Nginx Deployment (`docker-compose.yml` & `nginx.conf`)

Deploy the entire backend stack on an Ubuntu VPS (e.g., AWS Middle East UAE `me-central-1` or DigitalOcean) with SSL termination and caching.

### `docker-compose.yml`
```yaml
version: "3.9"

services:
  db:
    image: postgres:16-alpine
    restart: always
    environment:
      POSTGRES_USER: uaeprice_admin
      POSTGRES_PASSWORD: CHANGE_THIS_STRONG_PASSWORD
      POSTGRES_DB: uaeprice_prod
    volumes:
      - pgdata:/var/lib/postgresql/data
      - ./database/schema.sql:/docker-entrypoint-initdb.d/schema.sql

  redis:
    image: redis:7-alpine
    restart: always

  api:
    build: ./backend
    restart: always
    depends_on:
      - db
      - redis
    environment:
      DATABASE_URL: postgresql://uaeprice_admin:CHANGE_THIS_STRONG_PASSWORD@db:5432/uaeprice_prod
      REDIS_URL: redis://redis:6379/0
    ports:
      - "127.0.0.1:8000:8000"

  nginx:
    image: nginx:alpine
    restart: always
    depends_on:
      - api
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./nginx/nginx.conf:/etc/nginx/conf.d/default.conf
      - /etc/letsencrypt:/etc/letsencrypt:ro

volumes:
  pgdata:
```

### `nginx/nginx.conf`
```nginx
server {
    listen 80;
    server_name uaeprices.livemereja.uk;

    client_max_body_size 50M; # Allows large 100,000-row retailer Excel/CSV uploads

    location /api/ {
        proxy_pass http://api:8000/api/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }

    location / {
        proxy_pass http://127.0.0.1:3000; # Next.js / React Frontend
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

---

## 3. UAE Retailer Objection Handling Playbook (Field Cheat Sheet)

Use these direct, trust-building answers when store owners or IT supervisors hesitate during meetings:

| Retailer Objection | What They Are Really Worried About | Your Exact Winning Response |
| :--- | :--- | :--- |
| **"We don't want competitors seeing our prices."** | Competitors already walk into their store or check their flyers/Instagram. They fear losing margin. | *"Your shelf prices are already public to anyone who walks into your showroom. What our portal gives you is the reverse: you get a private dashboard showing where your competitors are pricing above or below you—for free."* |
| **"Our IT / POS team is too busy for integrations."** | They think onboarding requires weeks of software development or changing their POS. | *"Zero IT work is needed. Whatever Excel or CSV file your POS already exports at night, our 5MB Windows sync tool picks it up automatically—or your supervisor can drag-and-drop it in 10 seconds."* |
| **"What if a price changes in-store and your app shows the old price?"** | Angry shoppers demanding an expired promotional price at the cash counter. | *"Every listing displays a 'Last Verified' timestamp and links directly to your branch's live sync. Plus, your POS auto-sync updates our server within minutes whenever you end a promotion."* |
| **"Are you going to charge us 20%–30% commission like delivery apps?"** | Margin erosion from third-party delivery aggregators. | *"Never. We are a price discovery engine, not a delivery marketplace. We send shoppers directly to your store counter or your own website with 0% commission."* |
| **"How do we know you won't leak our supplier costs or sales data?"** | Data privacy and corporate confidentiality. | *"Our system physically rejects cost columns—we only ingest barcode, item name, and public AED shelf price. We sign a binding UAE Bilingual NDA before you send a single file."* |
