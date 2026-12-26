# UAE PriceCompare — WhatsApp Click-to-Lead & Merchant Prepaid Wallet Engine (FastAPI + React)

This module enables you to monetize high-intent buyers in **Auto Retail (spare parts, tires, batteries)** and **Kitchen & Home Appliances** right from launch. Instead of charging a sales commission, you charge merchants a small **Pay-Per-Lead fee (e.g., AED 3.00)** whenever a verified shopper clicks **"Chat on WhatsApp / Reserve at Branch"** with the exact SKU and price pre-filled.

---

## 1. Backend: Lead Redirect, Deduplication & Prepaid Wallet (`backend/lead_monetization.py`)

Features **24-hour IP/Session deduplication** (so a merchant is never billed twice if the same shopper clicks the button multiple times in one day) and **automatic wallet top-up / low-balance protection**.

```python
from datetime import datetime, timezone
import hashlib
from urllib.parse import quote
from fastapi import APIRouter, Header, HTTPException, Request
from fastapi.responses import RedirectResponse
import redis

redis_client = redis.Redis(host="redis", port=6379, db=0, decode_responses=True)

leads_router = APIRouter(prefix="/api/v1/leads", tags=["WhatsApp Lead Monetization"])

DEFAULT_CPL_AED = 3.00  # Cost Per Lead in AED


@leads_router.post("/wallet/topup")
async def topup_merchant_wallet(
    merchant_id: str,
    amount_aed: float,
    whatsapp_number: str,
    cpl_rate_aed: float = DEFAULT_CPL_AED,
    admin_secret: str = Header(..., alias="X-Admin-Secret"),
):
    """Credits a merchant's prepaid lead wallet after receiving AED payment."""
    if admin_secret != "CHANGE_THIS_SUPER_SECRET_ADMIN_KEY":
        raise HTTPException(status_code=403, detail="Unauthorized admin secret.")

    if amount_aed <= 0:
        raise HTTPException(status_code=400, detail="Top-up amount must be greater than 0 AED.")

    # Normalize UAE phone number (e.g., +971501234567 -> 971501234567)
    clean_phone = "".join(ch for ch in whatsapp_number if ch.isdigit())

    wallet_key = f"wallet:{merchant_id}"
    new_balance = redis_client.incrbyfloat(wallet_key, round(amount_aed, 2))

    redis_client.hset(
        f"merchant_lead_cfg:{merchant_id}",
        mapping={
            "whatsapp_number": clean_phone,
            "cpl_rate_aed": str(round(cpl_rate_aed, 2)),
            "updated_at": datetime.now(timezone.utc).isoformat(),
        },
    )

    return {
        "merchant_id": merchant_id,
        "new_wallet_balance_aed": round(float(new_balance), 2),
        "whatsapp_number": clean_phone,
        "cpl_rate_aed": round(cpl_rate_aed, 2),
    }


@leads_router.get("/whatsapp-redirect")
async def track_and_redirect_whatsapp(
    request: Request,
    merchant_id: str,
    branch_id: str,
    universal_id: str,
    item_name: str,
    price_aed: float,
):
    """
    1. Verifies merchant wallet balance.
    2. Deduplicates repeat clicks from the same shopper within 24 hours.
    3. Deducts CPL (AED 3.00) and logs the lead.
    4. Redirects shopper directly to the store's WhatsApp with pre-filled inquiry.
    """
    cfg = redis_client.hgetall(f"merchant_lead_cfg:{merchant_id}")
    if not cfg or not cfg.get("whatsapp_number"):
        raise HTTPException(status_code=404, detail="Merchant WhatsApp ordering is not enabled for this store.")

    cpl = float(cfg.get("cpl_rate_aed", DEFAULT_CPL_AED))
    wallet_key = f"wallet:{merchant_id}"
    current_balance = float(redis_client.get(wallet_key) or 0.0)

    if current_balance < cpl:
        raise HTTPException(
            status_code=402,
            detail="Merchant lead wallet balance depleted. Please contact store directly.",
        )

    # Deduplicate same shopper + same SKU + same merchant within 24 hours
    client_ip = request.client.host if request.client else "unknown"
    user_agent = request.headers.get("user-agent", "")
    visitor_hash = hashlib.sha256(f"{client_ip}:{user_agent}".encode("utf-8")).hexdigest()[:16]
    dedup_key = f"lead_dedup:{merchant_id}:{universal_id}:{visitor_hash}"

    is_new_unique_lead = redis_client.set(dedup_key, "1", nx=True, ex=86400)

    if is_new_unique_lead:
        remaining = redis_client.incrbyfloat(wallet_key, -cpl)
        month_bucket = datetime.now(timezone.utc).strftime("%Y%m")
        redis_client.incr(f"lead_count:{merchant_id}:{month_bucket}")
        redis_client.incrbyfloat(f"lead_spend:{merchant_id}:{month_bucket}", cpl)
    else:
        remaining = current_balance

    # Build clean UAE WhatsApp click-to-chat URL
    message = (
        f"Hello! I found this item on UAE PriceCompare (uaeprices.livemereja.uk):\n"
        f"• Item: {item_name}\n"
        f"• Code/SKU: {universal_id}\n"
        f"• Listed Price: AED {price_aed:.2f}\n"
        f"• Branch: {branch_id}\n"
        f"Is this currently in stock for pickup/delivery?"
    )
    wa_url = f"https://wa.me/{cfg['whatsapp_number']}?text={quote(message)}"

    return RedirectResponse(url=wa_url, status_code=302)


@leads_router.get("/wallet/status/{merchant_id}")
async def get_merchant_lead_stats(merchant_id: str):
    """Shows the merchant their remaining AED wallet balance and monthly leads delivered."""
    month_bucket = datetime.now(timezone.utc).strftime("%Y%m")
    balance = float(redis_client.get(f"wallet:{merchant_id}") or 0.0)
    leads_this_month = int(redis_client.get(f"lead_count:{merchant_id}:{month_bucket}") or 0)
    spend_this_month = float(redis_client.get(f"lead_spend:{merchant_id}:{month_bucket}") or 0.0)

    return {
        "merchant_id": merchant_id,
        "wallet_balance_aed": round(balance, 2),
        "leads_delivered_this_month": leads_this_month,
        "spend_this_month_aed": round(spend_this_month, 2),
    }
```

---

## 2. Frontend: React "Reserve via WhatsApp" CTA Button (`frontend/WhatsAppLeadButton.tsx`)

Drop this button inside your product comparison table next to auto parts, tires, and kitchen appliances:

```tsx
import React from "react";

interface WhatsAppLeadProps {
  merchantId: string;
  branchId: string;
  universalId: string;
  itemName: string;
  priceAed: number;
}

export default function WhatsAppLeadButton({
  merchantId,
  branchId,
  universalId,
  itemName,
  priceAed,
}: WhatsAppLeadProps) {
  const redirectUrl =
    `http://localhost:8000/api/v1/leads/whatsapp-redirect` +
    `?merchant_id=${encodeURIComponent(merchantId)}` +
    `&branch_id=${encodeURIComponent(branchId)}` +
    `&universal_id=${encodeURIComponent(universalId)}` +
    `&item_name=${encodeURIComponent(itemName)}` +
    `&price_aed=${priceAed}`;

  return (
    <a
      href={redirectUrl}
      target="_blank"
      rel="noopener noreferrer"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        backgroundColor: "#25D366",
        color: "#ffffff",
        padding: "7px 12px",
        borderRadius: 6,
        fontSize: 13,
        fontWeight: 700,
        textDecoration: "none",
      }}
    >
      <span>WhatsApp Store</span>
    </a>
  );
}
```
