# UAE PriceCompare — Commercial API Key, Tiered Rate-Limiting & Billing Module (FastAPI + Redis)

This module enables you to sell **Data-as-a-Service (DaaS) API keys** to **Amazon.ae FBA sellers, Noon merchants, repricing tools, and FMCG brands**. It enforces monthly request quotas, per-minute rate limits, and real-time usage metering in Redis.

---

## 1. Commercial API Tiers (`backend/api_monetization.py`)

```python
from datetime import datetime, timezone
import hashlib
import secrets
from typing import Optional
from fastapi import APIRouter, Depends, Header, HTTPException
import redis

# Connect to Redis (from your docker-compose.yml)
redis_client = redis.Redis(host="redis", port=6379, db=0, decode_responses=True)

billing_router = APIRouter(prefix="/api/v1/commercial", tags=["Commercial DaaS API"])

# Subscription Plans (AED / Month)
API_PLANS = {
    "FREE_TRIAL": {
        "price_aed": 0,
        "monthly_quota": 500,
        "rate_limit_per_min": 10,
        "allow_history": False,
        "allow_bulk_export": False,
    },
    "SELLER_STARTER_299": {
        "price_aed": 299,
        "monthly_quota": 25000,
        "rate_limit_per_min": 60,
        "allow_history": False,
        "allow_bulk_export": False,
    },
    "SELLER_PRO_899": {
        "price_aed": 899,
        "monthly_quota": 150000,
        "rate_limit_per_min": 300,
        "allow_history": True,
        "allow_bulk_export": True,
    },
    "ENTERPRISE_BRAND_1999": {
        "price_aed": 1999,
        "monthly_quota": 1000000,
        "rate_limit_per_min": 1000,
        "allow_history": True,
        "allow_bulk_export": True,
    },
}


def hash_api_key(raw_key: str) -> str:
    return hashlib.sha256(raw_key.encode("utf-8")).hexdigest()


@billing_router.post("/keys/issue")
async def issue_commercial_api_key(
    client_name: str,
    client_email: str,
    plan_code: str = "SELLER_STARTER_299",
    admin_secret: str = Header(..., alias="X-Admin-Secret"),
):
    """Admin endpoint to generate a paid API key after receiving AED payment/bank transfer."""
    if admin_secret != "CHANGE_THIS_SUPER_SECRET_ADMIN_KEY":
        raise HTTPException(status_code=403, detail="Unauthorized admin secret.")

    if plan_code not in API_PLANS:
        raise HTTPException(status_code=400, detail=f"Invalid plan. Choose from: {list(API_PLANS.keys())}")

    raw_key = f"uaepc_live_{secrets.token_urlsafe(24)}"
    key_hash = hash_api_key(raw_key)

    redis_client.hset(
        f"apikey:{key_hash}",
        mapping={
            "client_name": client_name,
            "client_email": client_email,
            "plan_code": plan_code,
            "status": "ACTIVE",
            "created_at": datetime.now(timezone.utc).isoformat(),
        },
    )

    return {
        "message": "Commercial API Key issued successfully. Save this raw key now; it will not be shown again.",
        "api_key": raw_key,
        "plan": plan_code,
        "limits": API_PLANS[plan_code],
    }


async def verify_commercial_api_key(x_api_key: Optional[str] = Header(None, alias="X-API-Key")) -> dict:
    """Dependency injected into paid DaaS endpoints to enforce rate limits & monthly quotas."""
    if not x_api_key:
        raise HTTPException(status_code=401, detail="Missing X-API-Key header. Subscribe at uaeprices.livemereja.uk")

    key_hash = hash_api_key(x_api_key)
    key_meta = redis_client.hgetall(f"apikey:{key_hash}")

    if not key_meta or key_meta.get("status") != "ACTIVE":
        raise HTTPException(status_code=403, detail="Invalid or suspended API Key.")

    plan_code = key_meta["plan_code"]
    plan = API_PLANS[plan_code]
    now = datetime.now(timezone.utc)

    # 1. Per-Minute Burst Rate Limit Check
    minute_bucket = now.strftime("%Y%m%d%H%M")
    rate_key = f"rate:{key_hash}:{minute_bucket}"
    current_rpm = redis_client.incr(rate_key)
    if current_rpm == 1:
        redis_client.expire(rate_key, 65)

    if current_rpm > plan["rate_limit_per_min"]:
        raise HTTPException(
            status_code=429,
            detail=f"Rate limit exceeded ({plan['rate_limit_per_min']} req/min). Upgrade your plan for higher throughput.",
        )

    # 2. Monthly Quota Check & Metering
    month_bucket = now.strftime("%Y%m")
    quota_key = f"quota:{key_hash}:{month_bucket}"
    monthly_used = redis_client.incr(quota_key)
    if monthly_used == 1:
        redis_client.expire(quota_key, 60 * 60 * 24 * 35)

    if monthly_used > plan["monthly_quota"]:
        raise HTTPException(
            status_code=402,
            detail=f"Monthly API quota of {plan['monthly_quota']} requests reached. Top up or upgrade your subscription.",
        )

    return {
        "client_name": key_meta["client_name"],
        "plan_code": plan_code,
        "plan_rules": plan,
        "monthly_used": monthly_used,
        "monthly_remaining": plan["monthly_quota"] - monthly_used,
    }


@billing_router.get("/usage")
async def check_api_usage(auth: dict = Depends(verify_commercial_api_key)):
    """Allows paid Amazon/Noon sellers to check their remaining monthly API calls."""
    return auth


@billing_router.get("/arbitrage-deals")
async def get_arbitrage_clearance_feed(
    min_discount_pct: float = 20.0,
    vertical: str = "",
    auth: dict = Depends(verify_commercial_api_key),
):
    """
    High-Value Endpoint for Amazon.ae FBA & Noon Sellers:
    Returns items currently discounted by >= min_discount_pct in UAE retail stores.
    """
    from main import LIVE_CATALOG_DB

    deals = []
    for store in LIVE_CATALOG_DB:
        if vertical and store["vertical"] != vertical:
            continue
        for item in store["items"]:
            reg = item.get("regular_price_aed", 0)
            promo = item.get("promo_price_aed")
            if promo and reg > 0 and promo < reg:
                discount_pct = round(((reg - promo) / reg) * 100, 1)
                if discount_pct >= min_discount_pct:
                    deals.append({
                        "universal_id": item["universal_id"],
                        "id_type": item["id_type"],
                        "brand": item["brand"],
                        "item_name_en": item["item_name_en"],
                        "retail_regular_aed": reg,
                        "retail_promo_aed": promo,
                        "discount_pct": discount_pct,
                        "store_name": store["merchant_name"],
                        "emirate": store["emirate"],
                        "updated_at": store["timestamp_utc"],
                    })

    deals.sort(key=lambda x: x["discount_pct"], reverse=True)
    return {
        "quota_remaining": auth["monthly_remaining"],
        "deals_found": len(deals),
        "deals": deals,
    }
```

---

## 2. How to Activate Commercial Billing in `backend/main.py`

1. Import and mount the router in `backend/main.py`:
   ```python
   from api_monetization import billing_router
   app.include_router(billing_router)
   ```
2. Issue a trial or paid key for an Amazon.ae seller via `curl`:
   ```bash
   curl -X POST "http://localhost:8000/api/v1/commercial/keys/issue?client_name=DubaiFBA_Trading&client_email=ops@dubaifba.ae&plan_code=SELLER_PRO_899"         -H "X-Admin-Secret: CHANGE_THIS_SUPER_SECRET_ADMIN_KEY"
   ```
3. The seller queries live UAE clearance deals using their `X-API-Key` header:
   ```bash
   curl -X GET "http://localhost:8000/api/v1/commercial/arbitrage-deals?min_discount_pct=15"         -H "X-API-Key: uaepc_live_YOUR_GENERATED_KEY"
   ```
