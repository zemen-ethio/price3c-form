from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, Request
from sqlalchemy.orm import Session
from sqlalchemy import select
from decimal import Decimal
import json, io, hashlib
import pandas as pd
from app.db import get_db
from app import models
from app.config import settings
from app.routers.auth import get_current_user, get_merchant_context
from app.utils import clean_cell, parse_decimal, normalize_identifier, is_valid_gtin, looks_sensitive_header, normalize_name

router = APIRouter(prefix="/api/v1/ingestion", tags=["ingestion"])

REQUIRED = {"universal_id", "item_name_en", "regular_price_aed"}
ALLOWED_MAP_KEYS = {"universal_id","item_name_en","item_name_ar","brand","regular_price_aed","promo_price_aed"}

@router.post("/inspect")
async def inspect(file: UploadFile = File(...), user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    if user.role != "merchant":
        raise HTTPException(status_code=403, detail="Merchant required")
    content = await file.read()
    if len(content) > settings.upload_max_bytes:
        raise HTTPException(status_code=400, detail="File too large")
    name = (file.filename or "").lower()
    try:
        if name.endswith(".csv"):
            df = pd.read_csv(io.BytesIO(content), nrows=5, dtype=str, keep_default_na=False)
        elif name.endswith(('.xlsx','.xls')):
            df = pd.read_excel(io.BytesIO(content), nrows=5, dtype=str)
        else:
            raise HTTPException(status_code=400, detail="Only CSV/XLSX allowed")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Parse error: {e}")
    cols = [str(c) for c in df.columns]
    sensitive = [c for c in cols if looks_sensitive_header(c)]
    sample = []
    for _, row in df.head(3).iterrows():
        sample.append({str(k): (None if str(v).strip().lower() in ('nan','') else str(v)) for k,v in row.items()})
    return {"filename": file.filename, "columns": cols, "sample_rows": sample, "sensitive_columns_detected": sensitive, "note": "Only mapped allow-listed columns will be imported. Raw file is deleted after processing."}


def read_df(content: bytes, filename: str) -> pd.DataFrame:
    name = filename.lower()
    if name.endswith('.csv'):
        return pd.read_csv(io.BytesIO(content), dtype=str, keep_default_na=False)
    if name.endswith(('.xlsx','.xls')):
        return pd.read_excel(io.BytesIO(content), dtype=str)
    raise HTTPException(status_code=400, detail="Only CSV/XLSX allowed")


def build_normalized_rows(df: pd.DataFrame, col_map: dict, id_type: str) -> tuple[list[dict], list[dict], int]:
    rows = []
    warnings = []
    skipped = 0
    for idx, row in df.iterrows():
        row_num = int(idx) + 2
        mapped_raw = {}
        for k, src in col_map.items():
            if k in ALLOWED_MAP_KEYS and src and src in row:
                mapped_raw[k] = clean_cell(row.get(src))
        raw_id = normalize_identifier(row.get(col_map.get('universal_id',''), None)) if col_map.get('universal_id') in row else None
        name_en = clean_cell(row.get(col_map.get('item_name_en',''), None)) if col_map.get('item_name_en') in row else None
        price = parse_decimal(row.get(col_map.get('regular_price_aed',''), None)) if col_map.get('regular_price_aed') in row else None
        if not raw_id or not name_en or price is None or price <= 0:
            skipped += 1
            continue
        promo = None
        if col_map.get('promo_price_aed') and col_map['promo_price_aed'] in row:
            promo = parse_decimal(row.get(col_map['promo_price_aed']))
            if promo is not None and (promo <= 0 or promo >= price):
                promo = None
        item = {
            'universal_id': raw_id,
            'id_type': id_type,
            'item_name_en': name_en,
            'item_name_ar': clean_cell(row.get(col_map.get('item_name_ar'))) if col_map.get('item_name_ar') in row else None,
            'brand': clean_cell(row.get(col_map.get('brand'))) if col_map.get('brand') in row else 'Generic',
            'regular_price_aed': str(price),
            'promo_price_aed': str(promo) if promo is not None else None,
        }
        # GTIN check digit warning but do not reject
        if id_type == 'EAN_UPC':
            valid = is_valid_gtin(raw_id)
            item['gtin_check_digit_valid'] = valid
            if not valid:
                warnings.append({'row': row_num, 'code': 'gtin_check_digit_invalid', 'universal_id': raw_id})
        rows.append(item)
    return rows, warnings, skipped


@router.post("/preview")
async def preview(
    branch_id: str = Form(...),
    vertical: str = Form(...),
    id_type: str = Form("EAN_UPC"),
    column_map_json: str = Form(...),
    file: UploadFile = File(...),
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    merchant, _mu = get_merchant_context(user, db)
    if merchant.status != 'approved':
        raise HTTPException(status_code=403, detail="Merchant not approved")
    branch = db.get(models.Branch, branch_id)
    if not branch or branch.merchant_id != merchant.id:
        raise HTTPException(status_code=404, detail="Branch not found")
    content = await file.read()
    if len(content) > settings.upload_max_bytes:
        raise HTTPException(status_code=400, detail="File too large")
    try:
        col_map = json.loads(column_map_json)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid column_map_json")
    for k in REQUIRED:
        if not col_map.get(k):
            raise HTTPException(status_code=400, detail=f"Missing mapping: {k}")
    df = read_df(content, file.filename or 'upload.csv')
    if len(df) > settings.upload_max_rows:
        raise HTTPException(status_code=400, detail="Too many rows")
    rows, warnings, skipped = build_normalized_rows(df, col_map, id_type)
    return {
        "merchant_id": merchant.id,
        "branch_id": branch.id,
        "vertical": vertical,
        "rows_total": len(df),
        "rows_ready": len(rows),
        "rows_skipped": skipped,
        "warnings": warnings[:100],
        "sample_normalized": rows[:5],
    }


@router.post("/publish")
async def publish(
    branch_id: str = Form(...),
    vertical: str = Form(...),
    id_type: str = Form("EAN_UPC"),
    column_map_json: str = Form(...),
    confirm_full_upload: bool = Form(False),
    file: UploadFile = File(...),
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    merchant, _mu = get_merchant_context(user, db)
    if merchant.status != 'approved':
        raise HTTPException(status_code=403, detail="Merchant not approved")
    branch = db.get(models.Branch, branch_id)
    if not branch or branch.merchant_id != merchant.id:
        raise HTTPException(status_code=404, detail="Branch not found")
    content = await file.read()
    if len(content) > settings.upload_max_bytes:
        raise HTTPException(status_code=400, detail="File too large")
    file_hash = hashlib.sha256(content).hexdigest()
    try:
        col_map = json.loads(column_map_json)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid column_map_json")
    for k in REQUIRED:
        if not col_map.get(k):
            raise HTTPException(status_code=400, detail=f"Missing mapping: {k}")
    df = read_df(content, file.filename or 'upload.csv')
    if len(df) > settings.upload_max_rows:
        raise HTTPException(status_code=400, detail="Too many rows")
    rows, warnings, skipped = build_normalized_rows(df, col_map, id_type)

    # idempotent no-op on same content hash for same branch
    existing = db.query(models.IngestionRun).filter(
        models.IngestionRun.branch_id == branch.id,
        models.IngestionRun.file_hash == file_hash,
        models.IngestionRun.status == 'published'
    ).first()
    if existing:
        return {"ok": True, "noop": True, "ingestion_run_id": existing.id, "items_published": existing.rows_published, "rows_skipped": existing.rows_skipped, "warnings": existing.warnings or []}

    run = models.IngestionRun(
        merchant_id=merchant.id, branch_id=branch.id, source='portal_upload', status='processing',
        filename=file.filename, file_hash=file_hash, rows_total=len(df), is_full_upload=confirm_full_upload,
        warnings=warnings[:200]
    )
    db.add(run); db.flush()

    published = 0
    seen_product_ids = set()
    for item in rows:
        # resolve/create product by identifier scope rules
        product = find_or_create_product(db, merchant, vertical, item)
        seen_product_ids.add(product.id)
        offer = db.query(models.Offer).filter(models.Offer.branch_id==branch.id, models.Offer.product_id==product.id).first()
        regular = Decimal(item['regular_price_aed'])
        promo = Decimal(item['promo_price_aed']) if item.get('promo_price_aed') else None
        effective = promo if promo is not None else regular
        if offer:
            old_effective = offer.promo_price_aed if offer.promo_price_aed is not None else offer.regular_price_aed
            # anomaly: >50% move held for review (flag in warnings, still publish price but mark run warning) - simple flag
            if old_effective and old_effective > 0:
                change = abs((effective - old_effective) / old_effective)
                if change > Decimal('0.50'):
                    warnings.append({'code':'price_anomaly_over_50pct','universal_id':item['universal_id'],'old':str(old_effective),'new':str(effective)})
            changed = (offer.regular_price_aed != regular or offer.promo_price_aed != promo or offer.in_stock != True)
            offer.regular_price_aed = regular
            offer.promo_price_aed = promo
            offer.in_stock = True
            offer.last_verified_at = run.created_at
            offer.display_name_en = item['item_name_en']
            offer.display_name_ar = item.get('item_name_ar')
            offer.source = 'portal_upload'
            db.add(offer)
            if changed:
                db.add(models.PriceHistory(offer_id=offer.id, branch_id=branch.id, product_id=product.id, regular_price_aed=regular, promo_price_aed=promo, effective_price_aed=effective, source='portal_upload', ingestion_run_id=run.id))
                db.add(models.AuditLog(actor_user_id=user.id, actor_type='merchant', action='offer_price_updated', entity_type='offer', entity_id=offer.id, before_json={'old_effective':str(old_effective)}, after_json={'regular':str(regular),'promo':str(promo) if promo else None}))
        else:
            offer = models.Offer(merchant_id=merchant.id, branch_id=branch.id, product_id=product.id, merchant_sku=item['universal_id'] if item['id_type']=='MERCHANT_SKU' else None,
                                 display_name_en=item['item_name_en'], display_name_ar=item.get('item_name_ar'), regular_price_aed=regular, promo_price_aed=promo, vat_included=True, in_stock=True, source='portal_upload', last_verified_at=run.created_at, is_demo=merchant.is_demo)
            db.add(offer); db.flush()
            db.add(models.PriceHistory(offer_id=offer.id, branch_id=branch.id, product_id=product.id, regular_price_aed=regular, promo_price_aed=promo, effective_price_aed=effective, source='portal_upload', ingestion_run_id=run.id))
            db.add(models.AuditLog(actor_user_id=user.id, actor_type='merchant', action='offer_created', entity_type='offer', entity_id=offer.id, after_json={'regular':str(regular),'promo':str(promo) if promo else None,'universal_id':item['universal_id']}))
        published += 1

    # full upload: mark missing items out of stock only after confirmation
    if confirm_full_upload:
        existing_offers = db.query(models.Offer).filter(models.Offer.branch_id==branch.id, models.Offer.in_stock==True).all()
        for o in existing_offers:
            if o.product_id not in seen_product_ids:
                o.in_stock = False
                db.add(o)
                db.add(models.AuditLog(actor_user_id=user.id, actor_type='merchant', action='offer_marked_out_of_stock', entity_type='offer', entity_id=o.id, before_json={'in_stock':True}, after_json={'in_stock':False,'reason':'full_upload_missing_confirmed'}))

    run.status = 'published'
    run.rows_published = published
    run.rows_skipped = skipped
    run.warnings = warnings[:200]
    db.add(run)
    # save column map
    existing_map = db.query(models.ColumnMap).filter(models.ColumnMap.merchant_id==merchant.id, models.ColumnMap.branch_id==branch.id, models.ColumnMap.vertical==vertical).first()
    if existing_map:
        existing_map.mapping_json = col_map
        db.add(existing_map)
    else:
        db.add(models.ColumnMap(merchant_id=merchant.id, branch_id=branch.id, vertical=vertical, mapping_json=col_map))
    db.commit()
    # raw file content is not stored (only processed in memory); nothing to delete
    return {"ok": True, "noop": False, "ingestion_run_id": run.id, "items_published": published, "rows_skipped": skipped, "warnings": warnings[:100], "raw_file_stored": False}


def find_or_create_product(db: Session, merchant: models.Merchant, vertical: str, item: dict) -> models.Product:
    id_type = item['id_type']
    uid = item['universal_id']
    brand = (item.get('brand') or 'Generic').strip()
    # matching scope rules
    q = db.query(models.ProductIdentifier).filter(models.ProductIdentifier.id_type==id_type, models.ProductIdentifier.value_text==uid)
    if id_type == 'EAN_UPC':
        ident = q.first()
    elif id_type in ('OEM_PART_NO','BRAND_MODEL_SKU'):
        ident = q.filter(models.ProductIdentifier.brand_scope==brand).first()
    elif id_type == 'MERCHANT_SKU':
        ident = q.filter(models.ProductIdentifier.merchant_scope==merchant.id).first()
    else:
        ident = q.first()
    if ident:
        return db.get(models.Product, ident.product_id)
    # no name-only auto-merge; create new product + identifier
    product = models.Product(vertical=vertical, brand=brand, name_en=item['item_name_en'], name_ar=item.get('item_name_ar'), is_demo=merchant.is_demo)
    db.add(product); db.flush()
    ident = models.ProductIdentifier(product_id=product.id, id_type=id_type, value_text=uid,
                                     brand_scope=brand if id_type in ('OEM_PART_NO','BRAND_MODEL_SKU') else None,
                                     merchant_scope=merchant.id if id_type=='MERCHANT_SKU' else None,
                                     check_digit_valid=item.get('gtin_check_digit_valid'))
    db.add(ident); db.flush()
    return product
