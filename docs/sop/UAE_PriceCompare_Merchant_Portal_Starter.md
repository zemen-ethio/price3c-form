# UAE PriceCompare — Merchant Upload Portal Starter Kit (FastAPI + React)

This starter kit gives you a working **CSV/Excel-to-JSON Merchant Portal** ready for your live demo and pilot retailer onboarding. It supports **dynamic column mapping** so store supervisors can upload raw POS exports without reformatting their spreadsheets.

---

## 1. Backend: FastAPI Ingestion & Normalization Service (`backend/main.py`)

### Installation
```bash
pip install fastapi uvicorn pandas openpyxl python-multipart pydantic
uvicorn main:app --reload --port 8000
```

### `backend/main.py`
```python
from datetime import datetime, timezone
from io import BytesIO
from typing import Dict, List, Optional
import json
import pandas as pd
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

app = FastAPI(title="UAE PriceCompare Ingestion API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory store for demo purposes (replace with PostgreSQL + Redis in production)
LIVE_CATALOG_DB: List[dict] = []


class NormalizedItem(BaseModel):
    universal_id: str
    id_type: str
    brand: Optional[str] = "Generic"
    item_name_en: str
    item_name_ar: Optional[str] = None
    regular_price_aed: float
    promo_price_aed: Optional[float] = None
    vat_included: bool = True
    in_stock: bool = True


@app.post("/api/v1/merchant/inspect-headers")
async def inspect_headers(file: UploadFile = File(...)):
    """Step 1: Reads the retailer's raw CSV/XLSX and returns column headers + 3 sample rows."""
    content = await file.read()
    filename = file.filename.lower()

    try:
        if filename.endswith(".csv"):
            df = pd.read_csv(BytesIO(content), nrows=5)
        elif filename.endswith((".xlsx", ".xls")):
            df = pd.read_excel(BytesIO(content), nrows=5)
        else:
            raise HTTPException(status_code=400, detail="Unsupported file format. Upload CSV or Excel.")
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to parse spreadsheet: {str(exc)}")

    df = df.fillna("")
    return {
        "filename": file.filename,
        "columns": list(df.columns),
        "sample_rows": df.head(3).to_dict(orient="records"),
    }


@app.post("/api/v1/merchant/upload-catalog")
async def upload_catalog(
    merchant_id: str = Form(...),
    merchant_name: str = Form(...),
    branch_id: str = Form(...),
    emirate: str = Form(...),
    vertical: str = Form("SUPERMARKET"),
    id_type: str = Form("EAN_UPC"),
    column_map_json: str = Form(...),
    file: UploadFile = File(...),
):
    """
    Step 2: Maps retailer columns to UAE PriceCompare Universal JSON Schema,
    cleans prices, and updates the live JSON API feed.
    """
    try:
        col_map: Dict[str, str] = json.loads(column_map_json)
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Invalid column_map_json format.")

    required_keys = ["universal_id", "item_name_en", "regular_price_aed"]
    for key in required_keys:
        if not col_map.get(key):
            raise HTTPException(status_code=400, detail=f"Missing required column mapping: {key}")

    content = await file.read()
    filename = file.filename.lower()

    if filename.endswith(".csv"):
        df = pd.read_csv(BytesIO(content))
    elif filename.endswith((".xlsx", ".xls")):
        df = pd.read_excel(BytesIO(content))
    else:
        raise HTTPException(status_code=400, detail="Only CSV or Excel files are accepted.")

    normalized_items = []
    skipped_rows = 0

    for _, row in df.iterrows():
        raw_id = str(row.get(col_map["universal_id"], "")).strip()
        raw_name = str(row.get(col_map["item_name_en"], "")).strip()
        raw_price = row.get(col_map["regular_price_aed"], None)

        if not raw_id or raw_id == "nan" or not raw_name or pd.isna(raw_price):
            skipped_rows += 1
            continue

        try:
            clean_price = float(str(raw_price).replace("AED", "").replace(",", "").strip())
            if clean_price <= 0:
                skipped_rows += 1
                continue
        except ValueError:
            skipped_rows += 1
            continue

        promo_price = None
        if col_map.get("promo_price_aed") and col_map["promo_price_aed"] in row:
            raw_promo = row.get(col_map["promo_price_aed"])
            if not pd.isna(raw_promo) and str(raw_promo).strip() != "":
                try:
                    val = float(str(raw_promo).replace("AED", "").replace(",", "").strip())
                    if 0 < val < clean_price:
                        promo_price = val
                except ValueError:
                    pass

        brand_val = "Generic"
        if col_map.get("brand") and col_map["brand"] in row and not pd.isna(row[col_map["brand"]]):
            brand_val = str(row[col_map["brand"]]).strip()

        item_ar = None
        if col_map.get("item_name_ar") and col_map["item_name_ar"] in row and not pd.isna(row[col_map["item_name_ar"]]):
            item_ar = str(row[col_map["item_name_ar"]]).strip()

        normalized_items.append(
            {
                "universal_id": raw_id,
                "id_type": id_type,
                "brand": brand_val,
                "item_name_en": raw_name,
                "item_name_ar": item_ar,
                "regular_price_aed": round(clean_price, 2),
                "promo_price_aed": round(promo_price, 2) if promo_price else None,
                "vat_included": True,
                "in_stock": True,
            }
        )

    payload = {
        "merchant_id": merchant_id,
        "merchant_name": merchant_name,
        "branch_id": branch_id,
        "emirate": emirate,
        "vertical": vertical,
        "timestamp_utc": datetime.now(timezone.utc).isoformat(),
        "items_published": len(normalized_items),
        "rows_skipped": skipped_rows,
        "items": normalized_items,
    }

    # Replace previous feed from this merchant branch
    global LIVE_CATALOG_DB
    LIVE_CATALOG_DB = [
        entry for entry in LIVE_CATALOG_DB
        if not (entry["merchant_id"] == merchant_id and entry["branch_id"] == branch_id)
    ]
    LIVE_CATALOG_DB.append(payload)

    return payload


@app.get("/api/v1/public/compare")
async def compare_prices(q: str = "", barcode: str = "", vertical: str = ""):
    """Consumer App Endpoint: Returns real-time prices sorted lowest-to-highest across stores."""
    matches = []
    for store in LIVE_CATALOG_DB:
        if vertical and store["vertical"] != vertical:
            continue
        for item in store["items"]:
            if barcode and item["universal_id"] == barcode:
                matches.append({**item, "merchant_name": store["merchant_name"], "emirate": store["emirate"], "updated_at": store["timestamp_utc"]})
            elif q and (q.lower() in item["item_name_en"].lower() or q.lower() in item["universal_id"].lower()):
                matches.append({**item, "merchant_name": store["merchant_name"], "emirate": store["emirate"], "updated_at": store["timestamp_utc"]})

    matches.sort(key=lambda x: x["promo_price_aed"] if x["promo_price_aed"] else x["regular_price_aed"])
    return {"count": len(matches), "results": matches}
```

---

## 2. Frontend: React Merchant Portal Component (`frontend/MerchantUploadPortal.tsx`)

This React component lets a store supervisor upload their POS file, map their columns visually, and preview the live JSON feed during your sales demo.

```tsx
import React, { useState } from "react";

const API_BASE = "http://localhost:8000/api/v1";

export default function MerchantUploadPortal() {
  const [file, setFile] = useState<File | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [merchantName, setMerchantName] = useState("Al Madina Hypermarket - Sharjah");
  const [emirate, setEmirate] = useState("Sharjah");
  const [vertical, setVertical] = useState("SUPERMARKET");
  const [colMap, setColMap] = useState<Record<string, string>>({
    universal_id: "",
    item_name_en: "",
    item_name_ar: "",
    brand: "",
    regular_price_aed: "",
    promo_price_aed: "",
  });
  const [jsonResult, setJsonResult] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const handleFileSelect = async (selectedFile: File) => {
    setFile(selectedFile);
    setJsonResult(null);
    const formData = new FormData();
    formData.append("file", selectedFile);

    const res = await fetch(`${API_BASE}/merchant/inspect-headers`, {
      method: "POST",
      body: formData,
    });
    const data = await res.json();
    if (data.columns) {
      setHeaders(data.columns);
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setLoading(true);

    const formData = new FormData();
    formData.append("merchant_id", "AE-DEMO-001");
    formData.append("merchant_name", merchantName);
    formData.append("branch_id", "BR-MAIN");
    formData.append("emirate", emirate);
    formData.append("vertical", vertical);
    formData.append("id_type", vertical === "AUTO_RETAIL" ? "OEM_PART_NO" : "EAN_UPC");
    formData.append("column_map_json", JSON.stringify(colMap));
    formData.append("file", file);

    const res = await fetch(`${API_BASE}/merchant/upload-catalog`, {
      method: "POST",
      body: formData,
    });
    const output = await res.json();
    setJsonResult(output);
    setLoading(false);
  };

  return (
    <div style={{ maxWidth: 900, margin: "2rem auto", fontFamily: "sans-serif", padding: "1.5rem", border: "1px solid #e2e8f0", borderRadius: 8 }}>
      <h2 style={{ color: "#0f172a" }}>UAE PriceCompare — Merchant Catalog Sync Portal</h2>
      <p style={{ color: "#475569" }}>Upload your daily POS export (CSV or Excel). Map your columns once to publish live prices.</p>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "1rem", marginBottom: "1rem" }}>
        <div>
          <label>Store / Brand Name</label>
          <input value={merchantName} onChange={(e) => setMerchantName(e.target.value)} style={{ width: "100%", padding: 8 }} />
        </div>
        <div>
          <label>Emirate</label>
          <select value={emirate} onChange={(e) => setEmirate(e.target.value)} style={{ width: "100%", padding: 8 }}>
            <option>Dubai</option>
            <option>Abu Dhabi</option>
            <option>Sharjah</option>
            <option>Ajman</option>
            <option>Ras Al Khaimah</option>
            <option>Fujairah</option>
            <option>Umm Al Quwain</option>
          </select>
        </div>
        <div>
          <label>Retail Vertical</label>
          <select value={vertical} onChange={(e) => setVertical(e.target.value)} style={{ width: "100%", padding: 8 }}>
            <option value="SUPERMARKET">Supermarket &amp; Grocery</option>
            <option value="AUTO_RETAIL">Auto Parts &amp; Cars</option>
            <option value="KITCHEN_APPLIANCES">Kitchen &amp; Home Appliances</option>
            <option value="SERVICES">Services</option>
          </select>
        </div>
      </div>

      <div style={{ padding: "1rem", background: "#f8fafc", border: "2px dashed #94a3b8", borderRadius: 6, marginBottom: "1.5rem" }}>
        <input
          type="file"
          accept=".csv,.xlsx,.xls"
          onChange={(e) => e.target.files?.[0] && handleFileSelect(e.target.files[0])}
        />
      </div>

      {headers.length > 0 && (
        <form onSubmit={handlePublish}>
          <h3>Map Your POS Columns</h3>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem", marginBottom: "1rem" }}>
            {[
              { key: "universal_id", label: "Barcode / SKU / OEM Part No. *" },
              { key: "item_name_en", label: "Item Name (English) *" },
              { key: "regular_price_aed", label: "Regular Price (AED) *" },
              { key: "promo_price_aed", label: "Promo / Offer Price (Optional)" },
              { key: "brand", label: "Brand Name (Optional)" },
              { key: "item_name_ar", label: "Item Name Arabic (Optional)" },
            ].map((field) => (
              <div key={field.key}>
                <label style={{ fontSize: 13, fontWeight: 600 }}>{field.label}</label>
                <select
                  required={field.label.includes("*")}
                  value={colMap[field.key]}
                  onChange={(e) => setColMap({ ...colMap, [field.key]: e.target.value })}
                  style={{ width: "100%", padding: 8 }}
                >
                  <option value="">-- Select POS Column --</option>
                  {headers.map((h) => (
                    <option key={h} value={h}>{h}</option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          <button
            type="submit"
            disabled={loading}
            style={{ background: "#10b981", color: "#fff", padding: "10px 20px", border: "none", borderRadius: 6, fontWeight: "bold", cursor: "pointer" }}
          >
            {loading ? "Syncing Feed..." : "Publish to Live JSON Feed"}
          </button>
        </form>
      )}

      {jsonResult && (
        <div style={{ marginTop: "1.5rem" }}>
          <h4 style={{ color: "#047857" }}>
            Published {jsonResult.items_published} items (Skipped {jsonResult.rows_skipped} invalid rows)
          </h4>
          <pre style={{ background: "#0f172a", color: "#e2e8f0", padding: 12, borderRadius: 6, maxHeight: 300, overflow: "auto", fontSize: 12 }}>
            {JSON.stringify(jsonResult, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}
```
