from fastapi import APIRouter, Depends, HTTPException, Header, Request
from sqlalchemy.orm import Session
from pydantic import BaseModel
from datetime import datetime, timezone
from decimal import Decimal
import secrets, hashlib
from app.db import get_db
from app import models
from app.routers.auth import get_current_user

router = APIRouter(prefix="/api/v1/commercial", tags=["commercial"])

PLANS = {
    "FREE_TRIAL": {"price_aed":0,"monthly_quota":500,"rate_limit_per_min":10,"allow_history":False,"allow_bulk_export":False},
    "SELLER_STARTER_299": {"price_aed":299,"monthly_quota":25000,"rate_limit_per_min":60,"allow_history":False,"allow_bulk_export":False},
    "SELLER_PRO_899": {"price_aed":899,"monthly_quota":150000,"rate_limit_per_min":300,"allow_history":True,"allow_bulk_export":True},
    "ENTERPRISE_BRAND_1999": {"price_aed":1999,"monthly_quota":1000000,"rate_limit_per_min":1000,"allow_history":True,"allow_bulk_export":True},
}

def hash_key(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()

class IssueKeyBody(BaseModel):
    client_name: str
    client_email: str
    plan_code: str = "FREE_TRIAL"

@router.post("/keys/issue")
def issue_key(body: IssueKeyBody, user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    if user.role != 'admin':
        raise HTTPException(status_code=403, detail="Admin required")
    if body.plan_code not in PLANS:
        raise HTTPException(status_code=400, detail="Invalid plan")
    raw = f"uaepc_live_{secrets.token_urlsafe(24)}"
    rec = models.ApiKey(owner_type='external_data', name=body.client_name, prefix=raw[:14], key_hash=hash_key(raw), plan_code=body.plan_code, monthly_quota=PLANS[body.plan_code]['monthly_quota'], rate_limit_per_min=PLANS[body.plan_code]['rate_limit_per_min'], active=True)
    db.add(rec); db.commit()
    return {"api_key": raw, "plan": body.plan_code, "limits": PLANS[body.plan_code], "note":"Save this key now; only hash is stored."}


def get_api_key(request: Request, db: Session = Depends(get_db)) -> models.ApiKey:
    raw = request.headers.get('X-API-Key')
    if not raw:
        raise HTTPException(status_code=401, detail="Missing X-API-Key")
    key = db.query(models.ApiKey).filter(models.ApiKey.key_hash==hash_key(raw), models.ApiKey.active==True).first()
    if not key:
        raise HTTPException(status_code=403, detail="Invalid API key")
    # monthly quota (count only successful requests by incrementing here; caller is a successful endpoint)
    month = datetime.now(timezone.utc).strftime('%Y%m')
    usage = db.query(models.ApiUsage).filter(models.ApiUsage.api_key_id==key.id, models.ApiUsage.month_bucket==month).first()
    if not usage:
        usage = models.ApiUsage(api_key_id=key.id, month_bucket=month, count=0)
        db.add(usage); db.flush()
    if usage.count >= (key.monthly_quota or 0):
        db.commit()
        raise HTTPException(status_code=402, detail="Monthly quota reached")
    usage.count += 1
    db.add(usage); db.commit(); db.refresh(usage)
    key._usage = usage.count
    return key

@router.get("/usage")
def usage(request: Request, db: Session = Depends(get_db)):
    key = get_api_key(request, db)
    return {"plan_code":key.plan_code,"monthly_used":key._usage,"monthly_remaining":(key.monthly_quota or 0)-key._usage}

@router.get("/arbitrage-deals")
def deals(min_discount_pct: float = 20.0, vertical: str = "", emirate: str = "", request: Request = None, db: Session = Depends(get_db)):
    key = get_api_key(request, db)
    qry = db.query(models.Offer, models.Product, models.Branch, models.Merchant).join(models.Product, models.Product.id==models.Offer.product_id).join(models.Branch, models.Branch.id==models.Offer.branch_id).join(models.Merchant, models.Merchant.id==models.Offer.merchant_id).filter(models.Offer.in_stock==True, models.Offer.promo_price_aed.isnot(None), models.Merchant.status=='approved')
    if vertical: qry = qry.filter(models.Product.vertical==vertical)
    if emirate: qry = qry.filter(models.Branch.emirate==emirate)
    out = []
    for offer, product, branch, merchant in qry.all():
        reg = float(offer.regular_price_aed); promo = float(offer.promo_price_aed)
        if reg <= 0 or promo >= reg: continue
        pct = round(((reg-promo)/reg)*100,1)
        if pct < min_discount_pct: continue
        out.append({"universal_id": db.query(models.ProductIdentifier.value_text).filter(models.ProductIdentifier.product_id==product.id).limit(1).scalar(),
                    "item_name_en":product.name_en,"brand":product.brand,"vertical":product.vertical,
                    "regular_price_aed":reg,"promo_price_aed":promo,"discount_pct":pct,
                    "merchant_name":merchant.name,"emirate":branch.emirate,"last_verified_at":offer.last_verified_at.isoformat() if offer.last_verified_at else None})
    out.sort(key=lambda x:x['discount_pct'], reverse=True)
    return {"quota_remaining": (key.monthly_quota or 0)-key._usage, "deals_found": len(out), "deals": out[:500]}
