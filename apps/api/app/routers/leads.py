from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from decimal import Decimal
import hashlib
from app.db import get_db
from app import models

router = APIRouter(prefix="/api/v1/leads", tags=["leads"])

CPL = Decimal('3.00')

def real_ip(request: Request) -> str:
    # trust X-Forwarded-For only from trusted proxy (Caddy local); in sandbox take first
    xff = request.headers.get('x-forwarded-for')
    if xff:
        return xff.split(',')[0].strip()
    return request.client.host if request.client else 'unknown'

@router.get("/whatsapp/{offer_id}")
def whatsapp_redirect(offer_id: str, request: Request, db: Session = Depends(get_db)):
    offer = db.get(models.Offer, offer_id)
    if not offer or not offer.in_stock:
        raise HTTPException(status_code=404, detail="Offer unavailable")
    merchant = db.get(models.Merchant, offer.merchant_id)
    branch = db.get(models.Branch, offer.branch_id)
    product = db.get(models.Product, offer.product_id)
    if not merchant or merchant.status != 'approved' or not branch:
        raise HTTPException(status_code=404, detail="Unavailable")

    # Bot/rate guard (simple): deny obvious empty UA; real rate limiting handled by Caddy/Redis in prod
    ua = (request.headers.get('user-agent') or '').strip()
    if len(ua) < 10:
        raise HTTPException(status_code=400, detail="Invalid request")

    ip = real_ip(request)
    visitor_hash = hashlib.sha256(f"{ip}|{ua}".encode()).hexdigest()
    dedup_key = hashlib.sha256(f"{merchant.id}|{offer.id}|{visitor_hash}|24h".encode()).hexdigest()

    # dedup: if exists return redirect without billing
    existing = db.query(models.Lead).filter(models.Lead.dedup_key==dedup_key).first()
    if existing:
        wa = build_wa_url(merchant, branch, product, offer)
        return RedirectResponse(url=wa, status_code=302)

    # atomic wallet deduction
    try:
        with db.begin_nested():
            mrow = db.query(models.Merchant).filter(models.Merchant.id==merchant.id).with_for_update().first()
            last = db.query(models.WalletLedger).filter(models.WalletLedger.merchant_id==merchant.id).order_by(models.WalletLedger.created_at.desc()).with_for_update().first()
            balance = Decimal(last.balance_after) if last else Decimal('0.00')
            if balance < CPL:
                # hide button in UI; API returns 404-style generic unavailable (no billing error leakage)
                raise HTTPException(status_code=404, detail="Unavailable")
            new_balance = (balance - CPL).quantize(Decimal('0.01'))
            ledger = models.WalletLedger(merchant_id=merchant.id, type='debit', amount_aed=CPL, balance_after=new_balance, ref_type='whatsapp_lead', ref_id=offer.id, idempotency_key=f"lead:{dedup_key}")
            db.add(ledger); db.flush()
            lead = models.Lead(merchant_id=merchant.id, branch_id=branch.id, offer_id=offer.id, channel='whatsapp', cpl_aed=CPL, status='billed', visitor_hash=visitor_hash, dedup_key=dedup_key, ledger_id=ledger.id)
            db.add(lead)
        db.commit()
    except IntegrityError:
        db.rollback()
        # duplicate due to race - treat as dedup
    except HTTPException:
        db.rollback(); raise

    wa = build_wa_url(merchant, branch, product, offer)
    return RedirectResponse(url=wa, status_code=302)


def build_wa_url(merchant, branch, product, offer) -> str:
    # phone from merchant contact? sandbox: use placeholder env-less number if missing
    phone = ''.join(ch for ch in (merchant.contact_email or '') if ch.isdigit()) # not ideal; real system stores whatsapp
    # store whatsapp on merchant later; fallback demo number
    if len(phone) < 8:
        phone = '971500000000'
    msg = (
        f"Hello! I found this item on UAE PriceCompare: "
        f"{product.name_en} | SKU: {db_safe_id(product, offer)} | "
        f"Price: AED {float(offer.promo_price_aed if offer.promo_price_aed is not None else offer.regular_price_aed):.2f} | "
        f"Branch: {branch.name}. Is this available?"
    )
    from urllib.parse import quote
    return f"https://wa.me/{phone}?text={quote(msg)}"

def db_safe_id(product, offer):
    # show identifier; fallback
    return offer.merchant_sku or product.id[:8]
