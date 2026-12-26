from fastapi import APIRouter, Depends, HTTPException, Header
from sqlalchemy.orm import Session
from pydantic import BaseModel
from app.db import get_db
from app import models
from app.routers.auth import require_admin

router = APIRouter(prefix="/api/v1/admin", tags=["admin"])

@router.get("/merchants")
def list_merchants(user: models.User = Depends(require_admin), db: Session = Depends(get_db)):
    rows = db.query(models.Merchant).order_by(models.Merchant.created_at.desc()).all()
    return [{"id":m.id,"name":m.name,"status":m.status,"trade_license_no":m.trade_license_no,"contact_email":m.contact_email,"is_demo":m.is_demo} for m in rows]

@router.post("/merchants/{merchant_id}/approve")
def approve(merchant_id: str, user: models.User = Depends(require_admin), db: Session = Depends(get_db)):
    m = db.get(models.Merchant, merchant_id)
    if not m: raise HTTPException(status_code=404, detail="Merchant not found")
    before=m.status; m.status='approved'; db.add(m)
    db.add(models.AuditLog(actor_user_id=user.id, actor_type='admin', action='merchant_approved', entity_type='merchant', entity_id=m.id, before_json={'status':before}, after_json={'status':m.status}))
    db.commit(); return {"ok":True,"status":m.status}

@router.post("/merchants/{merchant_id}/reject")
def reject(merchant_id: str, user: models.User = Depends(require_admin), db: Session = Depends(get_db)):
    m = db.get(models.Merchant, merchant_id)
    if not m: raise HTTPException(status_code=404, detail="Merchant not found")
    before=m.status; m.status='rejected'; db.add(m)
    db.add(models.AuditLog(actor_user_id=user.id, actor_type='admin', action='merchant_rejected', entity_type='merchant', entity_id=m.id, before_json={'status':before}, after_json={'status':m.status}))
    db.commit(); return {"ok":True,"status":m.status}

class TopupBody(BaseModel):
    merchant_id: str
    amount_aed: float
    note: str | None = None

@router.post("/wallet/topups")
def topup(body: TopupBody, user: models.User = Depends(require_admin), db: Session = Depends(get_db)):
    from decimal import Decimal
    m = db.get(models.Merchant, body.merchant_id)
    if not m: raise HTTPException(status_code=404, detail="Merchant not found")
    amt = Decimal(str(body.amount_aed)).quantize(Decimal('0.01'))
    if amt <= 0: raise HTTPException(status_code=400, detail="Amount must be > 0")
    # atomic-ish in single tx with lock
    row = db.query(models.Merchant).filter(models.Merchant.id==m.id).with_for_update().first()
    last = db.query(models.WalletLedger).filter(models.WalletLedger.merchant_id==m.id).order_by(models.WalletLedger.created_at.desc()).first()
    balance = Decimal(last.balance_after) if last else Decimal('0.00')
    new_balance = (balance + amt).quantize(Decimal('0.01'))
    ledger = models.WalletLedger(merchant_id=m.id, type='topup', amount_aed=amt, balance_after=new_balance, ref_type='manual_admin_topup', note=body.note)
    db.add(ledger)
    db.add(models.AuditLog(actor_user_id=user.id, actor_type='admin', action='wallet_topup', entity_type='merchant', entity_id=m.id, after_json={'amount_aed':str(amt),'balance_after':str(new_balance)}))
    db.commit()
    return {"ok":True,"merchant_id":m.id,"balance_after_aed":str(new_balance)}

@router.get("/anomalies")
def anomalies(user: models.User = Depends(require_admin), db: Session = Depends(get_db)):
    runs = db.query(models.IngestionRun).order_by(models.IngestionRun.created_at.desc()).limit(100).all()
    out = []
    for r in runs:
        warns = r.warnings or []
        bad = [w for w in warns if isinstance(w, dict) and w.get('code')=='price_anomaly_over_50pct']
        if bad:
            out.append({"run_id":r.id,"merchant_id":r.merchant_id,"branch_id":r.branch_id,"count":len(bad),"items":bad[:20],"created_at":r.created_at.isoformat()})
    return out
