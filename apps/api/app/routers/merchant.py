from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel
from app.db import get_db
from app import models
from app.routers.auth import get_current_user, get_merchant_context

router = APIRouter(prefix="/api/v1/merchant", tags=["merchant"])


class BranchIn(BaseModel):
    name: str
    emirate: str
    area: str | None = None

@router.get("/branches")
def list_branches(user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    merchant, _ = get_merchant_context(user, db)
    rows = db.query(models.Branch).filter(models.Branch.merchant_id==merchant.id).order_by(models.Branch.created_at.desc()).all()
    return [{"id":b.id,"name":b.name,"emirate":b.emirate,"area":b.area,"is_active":b.is_active} for b in rows]

@router.post("/branches")
def create_branch(body: BranchIn, user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    merchant, _ = get_merchant_context(user, db)
    if merchant.status != 'approved':
        # allow creating branch record but uploads still blocked; keep simple
        pass
    b = models.Branch(merchant_id=merchant.id, name=body.name.strip(), emirate=body.emirate.strip(), area=(body.area or None))
    db.add(b); db.commit(); db.refresh(b)
    return {"id":b.id,"name":b.name,"emirate":b.emirate}

@router.get("/runs")
def runs(user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    merchant, _ = get_merchant_context(user, db)
    rows = db.query(models.IngestionRun).filter(models.IngestionRun.merchant_id==merchant.id).order_by(models.IngestionRun.created_at.desc()).limit(50).all()
    return [{"id":r.id,"branch_id":r.branch_id,"status":r.status,"filename":r.filename,"rows_published":r.rows_published,"rows_skipped":r.rows_skipped,"created_at":r.created_at.isoformat(),"warnings_count":len(r.warnings or [])} for r in rows]

@router.get("/benchmark")
def benchmark(branch_id: str, emirate: str | None = None, user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    merchant, _ = get_merchant_context(user, db)
    branch = db.get(models.Branch, branch_id)
    if not branch or branch.merchant_id != merchant.id:
        raise HTTPException(status_code=404, detail="Branch not found")
    # own offers
    own = db.query(models.Offer, models.Product).join(models.Product, models.Product.id==models.Offer.product_id).filter(models.Offer.branch_id==branch.id).all()
    target_emirate = emirate or branch.emirate
    items = []
    cheapest=competitive=overpriced=unmatched=0
    for offer, product in own:
        my_price = float(offer.promo_price_aed if offer.promo_price_aed is not None else offer.regular_price_aed)
        # competing prices: same product, other merchants, approved, in stock, same emirate by default, one price per competing merchant (min across its branches)
        comp_rows = db.query(models.Offer.regular_price_aed, models.Offer.promo_price_aed, models.Offer.merchant_id).join(models.Branch, models.Branch.id==models.Offer.branch_id).join(models.Merchant, models.Merchant.id==models.Offer.merchant_id).filter(
            models.Offer.product_id==product.id,
            models.Offer.merchant_id != merchant.id,
            models.Offer.in_stock==True,
            models.Merchant.status=='approved',
            models.Branch.emirate==target_emirate,
        ).all()
        by_merchant = {}
        for reg,promo,mid in comp_rows:
            eff = float(promo if promo is not None else reg)
            by_merchant[mid] = min(by_merchant.get(mid, eff), eff)
        prices = list(by_merchant.values())
        if len(prices) < 3:
            unmatched += 1
            items.append({
                'universal_id': db.query(models.ProductIdentifier.value_text).filter(models.ProductIdentifier.product_id==product.id).limit(1).scalar(),
                'item_name_en': product.name_en,
                'your_price_aed': my_price,
                'market_lowest_aed': None,
                'market_avg_aed': None,
                'market_highest_aed': None,
                'variance_vs_avg_pct': None,
                'competitor_count': len(prices),
                'position_status': 'INSUFFICIENT_MARKET_DATA',
            })
            continue
        market_min = round(min(prices),2); market_avg = round(sum(prices)/len(prices),2); market_max = round(max(prices),2)
        diff = round(((my_price-market_avg)/market_avg)*100,1) if market_avg else 0.0
        if my_price <= market_min:
            cheapest += 1; status='MARKET_LEADER_LOWEST'
        elif my_price <= market_avg:
            competitive += 1; status='BELOW_MARKET_AVG'
        else:
            overpriced += 1; status='ABOVE_MARKET_AVG'
        items.append({
            'universal_id': db.query(models.ProductIdentifier.value_text).filter(models.ProductIdentifier.product_id==product.id).limit(1).scalar(),
            'item_name_en': product.name_en,
            'your_price_aed': my_price,
            'market_lowest_aed': market_min,
            'market_avg_aed': market_avg,
            'market_highest_aed': market_max,
            'variance_vs_avg_pct': diff,
            'competitor_count': len(prices),
            'position_status': status,
        })
    items.sort(key=lambda x: (x['variance_vs_avg_pct'] is None, -(x['variance_vs_avg_pct'] or -9999)))
    matched = cheapest+competitive+overpriced
    score = round(((cheapest+competitive)/matched)*100,1) if matched else None
    return {
        'merchant_name': merchant.name,
        'emirate': target_emirate,
        'summary_kpis': {
            'total_skus_analyzed': len(own),
            'price_competitiveness_score_pct': score,
            'market_leader_lowest_skus': cheapest,
            'below_market_avg_skus': competitive,
            'above_market_avg_skus': overpriced,
            'insufficient_market_data_skus': unmatched,
        },
        'items': items,
        'privacy_note': 'Market figures shown only when >=3 competing merchants exist; own price excluded; one price per competitor.'
    }
