from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import or_, func
from decimal import Decimal
from pydantic import BaseModel
from datetime import datetime, timezone
from collections import defaultdict
import hashlib
from app.db import get_db
from app import models

router = APIRouter(prefix="/api/v1", tags=["public"])


def _iso(dt):
    if not dt:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat()

def _is_stale(dt):
    if not dt:
        return False
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return ((datetime.now(timezone.utc) - dt).total_seconds() > 48*3600)

def _stable_int(key: str) -> int:
    # stable positive int for frontend ids
    return int(hashlib.sha1(key.encode('utf-8')).hexdigest()[:12], 16)

def _iter_live_offers(db: Session, q: str = "", barcode: str = "", part_number: str = "", vertical: str = "", emirate: str = "", merchant: str = "", branch_id: str = ""):
    qry = db.query(models.Offer, models.Product, models.Branch, models.Merchant).join(
        models.Product, models.Product.id==models.Offer.product_id
    ).join(
        models.Branch, models.Branch.id==models.Offer.branch_id
    ).join(
        models.Merchant, models.Merchant.id==models.Offer.merchant_id
    ).filter(models.Offer.in_stock==True, models.Merchant.status=='approved', models.Branch.is_active==True)
    if vertical:
        qry = qry.filter(models.Product.vertical==vertical)
    if emirate:
        qry = qry.filter(models.Branch.emirate==emirate)
    if merchant:
        mlike = f"%{merchant.lower()}%"
        qry = qry.filter(func.lower(models.Merchant.name).like(mlike))
    if branch_id:
        qry = qry.filter(models.Branch.id==branch_id)
    if barcode:
        ids = db.query(models.ProductIdentifier.product_id).filter(models.ProductIdentifier.value_text==barcode)
        qry = qry.filter(models.Offer.product_id.in_(ids))
    elif part_number:
        ids = db.query(models.ProductIdentifier.product_id).filter(models.ProductIdentifier.value_text==part_number)
        qry = qry.filter(models.Offer.product_id.in_(ids))
    elif q:
        like = f"%{q.lower()}%"
        ident_ids = db.query(models.ProductIdentifier.product_id).filter(models.ProductIdentifier.value_text.ilike(like))
        qry = qry.filter(or_(
            func.lower(models.Product.name_en).like(like),
            func.lower(func.coalesce(models.Product.name_ar,'')).like(like),
            models.Offer.product_id.in_(ident_ids)
        ))
    return qry.all()

@router.get("/search")
def search(q: str = "", barcode: str = "", part_number: str = "", vertical: str = "", emirate: str = "", page: int = 1, limit: int = 30, db: Session = Depends(get_db)):
    page = max(1, page); limit = min(max(1, limit), 100)
    rows = _iter_live_offers(db, q=q, barcode=barcode, part_number=part_number, vertical=vertical, emirate=emirate)
    total = len(rows)
    rows = sorted(rows, key=lambda r: float(r[0].promo_price_aed if r[0].promo_price_aed is not None else r[0].regular_price_aed))
    rows = rows[(page-1)*limit : (page-1)*limit + limit]
    results = []
    for offer, product, branch, merchant in rows:
        effective = float(offer.promo_price_aed if offer.promo_price_aed is not None else offer.regular_price_aed)
        results.append({
            "offer_id": offer.id,
            "product_id": product.id,
            "universal_id": db.query(models.ProductIdentifier.value_text).filter(models.ProductIdentifier.product_id==product.id).order_by(models.ProductIdentifier.id).limit(1).scalar(),
            "item_name_en": product.name_en,
            "item_name_ar": product.name_ar,
            "brand": product.brand,
            "vertical": product.vertical,
            "merchant_id": merchant.id,
            "merchant_name": merchant.name,
            "branch_id": branch.id,
            "branch_name": branch.name,
            "emirate": branch.emirate,
            "regular_price_aed": float(offer.regular_price_aed),
            "promo_price_aed": float(offer.promo_price_aed) if offer.promo_price_aed is not None else None,
            "effective_price_aed": effective,
            "in_stock": offer.in_stock,
            "last_verified_at": _iso(offer.last_verified_at),
            "is_stale": _is_stale(offer.last_verified_at),
            "is_demo": offer.is_demo or merchant.is_demo,
        })
    results.sort(key=lambda x: x['effective_price_aed'])
    return {"count": total, "page": page, "limit": limit, "results": results}


class BasketItem(BaseModel):
    universal_id: str
    quantity: int = 1

class BasketReq(BaseModel):
    emirate: str | None = None
    min_split_savings_aed: float = 5.0
    items: list[BasketItem]



@router.get("/price3c/feed")
@router.get("/price3c/feed.json")
def price3c_feed(q: str = "", barcode: str = "", part_number: str = "", vertical: str = "", emirate: str = "", merchant: str = "", limit_products: int = 500, db: Session = Depends(get_db)):
    """Live JSON feed for price3c.com (compatible with frontend/public/uae_price_comparison.json shape).

    - Grouped by product (compare_key = universal_id when available, else product_id)
    - One comparison contains offers from ALL merchants/branches (so Lulu/Carrefour/etc show under same product)
    - Updates automatically when merchants publish new prices
    """
    limit_products = min(max(1, limit_products), 5000)
    rows = _iter_live_offers(db, q=q, barcode=barcode, part_number=part_number, vertical=vertical, emirate=emirate, merchant=merchant)

    # preload universal ids for involved products
    product_ids = list({p.id for _, p, _, _ in rows})
    uid_map = {}
    if product_ids:
        id_rows = db.query(models.ProductIdentifier.product_id, models.ProductIdentifier.value_text).filter(models.ProductIdentifier.product_id.in_(product_ids)).order_by(models.ProductIdentifier.product_id.asc(), models.ProductIdentifier.id.asc()).all()
        for pid, val in id_rows:
            uid_map.setdefault(pid, val)

    groups = {}
    for offer, product, branch, merch in rows:
        uid = uid_map.get(product.id) or f"PID-{product.id}"
        g = groups.get(uid)
        if not g:
            g = {
                "compare_key": uid,
                "title": product.name_en,
                "brand": product.brand or "",
                "category": product.vertical or "",
                "categories_str": product.category or (product.vertical or ""),
                "offers": [],
                "_best": None,
            }
            groups[uid] = g
        regular = float(offer.regular_price_aed)
        promo = float(offer.promo_price_aed) if offer.promo_price_aed is not None else None
        effective = promo if promo is not None else regular
        discount = ""
        if promo is not None and regular > 0 and promo < regular:
            discount = f"{round(((regular - promo) / regular) * 100)}%"
        offer_row = {
            "store": merch.name,
            "branch": branch.name,
            "emirate": branch.emirate,
            "latest_price": round(effective, 2),
            "was_price": round(regular, 2) if promo is not None else None,
            "previous_price": None,
            "discount": discount,
            "status": "in_stock" if offer.in_stock else "out_of_stock",
            "href": "",
            "updated_at_utc": _iso(offer.last_verified_at),
            "merchant_id": merch.id,
            "branch_id": branch.id,
            "offer_id": offer.id,
            "universal_id": uid,
        }
        g["offers"].append(offer_row)
        if g["_best"] is None or effective < g["_best"][0]:
            g["_best"] = (effective, merch.name, branch.name, branch.emirate)

    comparisons = []
    for g in groups.values():
        prices = [o["latest_price"] for o in g["offers"] if o["latest_price"] is not None]
        if not prices:
            continue
        best = g.pop("_best") or (min(prices), g["offers"][0]["store"], g["offers"][0]["branch"], g["offers"][0]["emirate"])
        g["lowest_price"] = round(min(prices), 2)
        g["highest_price"] = round(max(prices), 2)
        g["best_store"] = best[1]
        g["best_branch"] = best[2]
        g["best_emirate"] = best[3]
        g["best_url"] = ""
        g["listing_count"] = len(g["offers"])
        # keep offers sorted by price (then store/branch) for stable display
        g["offers"].sort(key=lambda o: (o["latest_price"], (o["store"] or "").lower(), (o["branch"] or "").lower()))
        comparisons.append(g)

    comparisons.sort(key=lambda c: ((c["title"] or "").lower(), (c["brand"] or "").lower(), c["compare_key"]))
    comparisons = comparisons[:limit_products]

    # flat listings (some consumers prefer it)
    listings = []
    for c in comparisons:
        for o in c["offers"]:
            listings.append({
                "compare_key": c["compare_key"],
                "title": c["title"],
                "brand": c["brand"],
                "category": c["category"],
                **o,
            })

    stores = {}
    for l in listings:
        k = (l["store"], l["branch"], l["emirate"])
        stores[k] = stores.get(k, 0) + 1

    return {
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "currency": "AED",
        "source": "price3c-form-live-feed",
        "summary": {
            "products": len(comparisons),
            "offers": len(listings),
            "merchants": len({l["store"] for l in listings}),
            "branches": len(stores),
        },
        "comparisons": comparisons,
        "listings": listings,
    }

@router.post("/basket/optimize")
def optimize_basket(req: BasketReq, db: Session = Depends(get_db)):
    if not req.items:
        raise HTTPException(status_code=400, detail="Basket cannot be empty")
    store_rows = db.query(models.Branch, models.Merchant).join(models.Merchant, models.Merchant.id==models.Branch.merchant_id).filter(models.Merchant.status=='approved', models.Branch.is_active==True)
    if req.emirate:
        store_rows = store_rows.filter(models.Branch.emirate==req.emirate)
    stores = store_rows.all()
    if not stores:
        raise HTTPException(status_code=404, detail="No active stores found")

    store_infos = []
    for branch, merchant in stores:
        key = f"{merchant.id}::{branch.id}"
        offers = db.query(models.Offer, models.Product).join(models.Product, models.Product.id==models.Offer.product_id).filter(models.Offer.branch_id==branch.id, models.Offer.in_stock==True).all()
        inv = {}
        for offer, product in offers:
            for ident in db.query(models.ProductIdentifier).filter(models.ProductIdentifier.product_id==product.id).all():
                inv[ident.value_text] = {
                    'offer_id': offer.id,
                    'universal_id': ident.value_text,
                    'item_name_en': product.name_en,
                    'unit_price_aed': float(offer.promo_price_aed if offer.promo_price_aed is not None else offer.regular_price_aed),
                    'is_promo': offer.promo_price_aed is not None,
                }
        store_infos.append({'key':key,'merchant_id':merchant.id,'merchant_name':merchant.name,'branch_id':branch.id,'branch_name':branch.name,'emirate':branch.emirate,'inv':inv})

    single_store_options = []
    for s in store_infos:
        total = 0.0
        missing = []
        lines = []
        for item in req.items:
            uid = item.universal_id
            qty = max(1, item.quantity)
            found = s['inv'].get(uid)
            if not found:
                missing.append(uid); continue
            line_total = round(found['unit_price_aed'] * qty, 2)
            total += line_total
            lines.append({**found,'quantity':qty,'line_total_aed':line_total})
        single_store_options.append({
            'merchant_id':s['merchant_id'],'merchant_name':s['merchant_name'],'branch_id':s['branch_id'],'branch_name':s['branch_name'],'emirate':s['emirate'],
            'complete_basket': len(missing)==0, 'missing_items': missing, 'total_aed': round(total,2), 'items': lines
        })
    single_store_options.sort(key=lambda x: (not x['complete_basket'], x['total_aed']))

    complete_options = [o for o in single_store_options if o['complete_basket']]
    best_single = complete_options[0] if complete_options else None

    split = {}
    multi_total = 0.0
    unmatched = []
    for item in req.items:
        uid=item.universal_id; qty=max(1,item.quantity)
        best=None; best_store=None
        for s in store_infos:
            found=s['inv'].get(uid)
            if not found: continue
            if best is None or found['unit_price_aed'] < best['unit_price_aed']:
                best=found; best_store=s
        if not best:
            unmatched.append(uid); continue
        line_total=round(best['unit_price_aed']*qty,2)
        multi_total += line_total
        k=best_store['key']
        if k not in split:
            split[k]={'merchant_id':best_store['merchant_id'],'merchant_name':best_store['merchant_name'],'branch_id':best_store['branch_id'],'branch_name':best_store['branch_name'],'emirate':best_store['emirate'],'subtotal_aed':0.0,'items':[]}
        split[k]['subtotal_aed']=round(split[k]['subtotal_aed']+line_total,2)
        split[k]['items'].append({**best,'quantity':qty,'line_total_aed':line_total})
    multi_total = round(multi_total,2)
    single_total = best_single['total_aed'] if best_single else None
    savings = round(single_total - multi_total,2) if (single_total is not None and len(unmatched)==0) else None
    savings_pct = round((savings/single_total)*100,1) if (savings is not None and single_total and single_total>0) else None
    recommend_split = bool(best_single and savings is not None and len(split)>1 and savings >= req.min_split_savings_aed and len(unmatched)==0)
    return {
        'summary':{
            'recommended_strategy': 'MULTI_STORE_SPLIT' if recommend_split else 'SINGLE_STORE_ONE_STOP',
            'best_single_store_total_aed': single_total,
            'multi_store_split_total_aed': multi_total if len(unmatched)==0 else None,
            'net_savings_aed': savings if recommend_split or (savings is not None and savings>=0) else None,
            'net_savings_percent': savings_pct if recommend_split or (savings is not None and savings>=0) else None,
            'stores_involved_in_split': len(split),
            'unmatched_items': unmatched,
            'all_items_available_in_one_store': best_single is not None,
            'min_split_savings_aed': req.min_split_savings_aed,
        },
        'best_single_store': best_single,
        'all_single_store_rankings': single_store_options,
        'multi_store_split_breakdown': list(split.values()),
    }
