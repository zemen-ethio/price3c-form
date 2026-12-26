# UAE PriceCompare — Smart Basket Optimization Engine (FastAPI + React)

This module implements the **Smart Basket** feature on your consumer dashboard (`uaeprices.livemereja.uk`). Given a shopper's basket of barcodes, OEM part numbers, or appliance SKUs, it calculates:
1. **Cheapest Single Store (One-Stop Trip):** Finds the single store branch that carries all requested items at the lowest combined AED total.
2. **Optimal Multi-Store Split (Maximum Savings):** Finds the cheapest store for each individual item, splits the basket across stores, and calculates exact **AED Savings** and **Percentage Saved** (factoring in an optional fuel/travel threshold so shoppers only split when savings justify visiting two stores).

---

## 1. Backend: Smart Basket Endpoint (`backend/smart_basket.py`)

Add this router to your FastAPI backend (`main.py` via `app.include_router(smart_basket_router)`):

```python
from typing import Dict, List, Optional
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

smart_basket_router = APIRouter(prefix="/api/v1/basket", tags=["Smart Basket"])


class BasketItemRequest(BaseModel):
    universal_id: str = Field(..., example="6291003011234")
    quantity: int = Field(1, ge=1, le=100)


class SmartBasketRequest(BaseModel):
    emirate: Optional[str] = Field(None, example="Sharjah")
    min_split_savings_aed: float = Field(10.0, description="Minimum AED savings required to recommend splitting across 2+ stores")
    items: List[BasketItemRequest]


def get_effective_price(item: dict) -> float:
    promo = item.get("promo_price_aed")
    reg = item.get("regular_price_aed")
    return float(promo) if (promo is not None and promo > 0) else float(reg)


def optimize_basket(catalog_db: List[dict], request: SmartBasketRequest) -> dict:
    if not request.items:
        raise HTTPException(status_code=400, detail="Basket cannot be empty.")

    # Filter stores by Emirate if specified
    stores = [
        s for s in catalog_db
        if not request.emirate or s.get("emirate", "").lower() == request.emirate.lower()
    ]

    if not stores:
        raise HTTPException(status_code=404, detail="No active stores found for the selected Emirate.")

    # Index catalog items per store: store_key -> { universal_id: item_dict }
    store_indexes: Dict[str, dict] = {}
    store_meta: Dict[str, dict] = {}

    for s in stores:
        key = f"{s['merchant_id']}::{s['branch_id']}"
        store_meta[key] = {
            "merchant_id": s["merchant_id"],
            "merchant_name": s["merchant_name"],
            "branch_id": s["branch_id"],
            "emirate": s["emirate"],
            "updated_at": s["timestamp_utc"],
        }
        store_indexes[key] = {
            item["universal_id"]: item
            for item in s.get("items", [])
            if item.get("in_stock", True)
        }

    # 1. Calculate Single-Store Totals (All stores ranked by total AED cost)
    single_store_options = []
    for key, inv in store_indexes.items():
        total_aed = 0.0
        missing_ids = []
        line_items = []

        for req_item in request.items:
            uid = req_item.universal_id
            qty = req_item.quantity
            if uid in inv:
                unit_price = get_effective_price(inv[uid])
                line_total = round(unit_price * qty, 2)
                total_aed += line_total
                line_items.append({
                    "universal_id": uid,
                    "item_name_en": inv[uid]["item_name_en"],
                    "item_name_ar": inv[uid].get("item_name_ar"),
                    "quantity": qty,
                    "unit_price_aed": unit_price,
                    "line_total_aed": line_total,
                    "is_promo": inv[uid].get("promo_price_aed") is not None,
                })
            else:
                missing_ids.append(uid)

        single_store_options.append({
            **store_meta[key],
            "complete_basket": len(missing_ids) == 0,
            "missing_items": missing_ids,
            "total_aed": round(total_aed, 2),
            "items": line_items,
        })

    # Sort: complete baskets first, then lowest total AED
    single_store_options.sort(key=lambda x: (not x["complete_basket"], x["total_aed"]))
    best_single_store = single_store_options[0] if single_store_options else None

    # 2. Calculate Multi-Store Split Optimization (Cheapest store per item)
    split_plan: Dict[str, dict] = {}
    multi_store_total = 0.0
    unmatched_items = []

    for req_item in request.items:
        uid = req_item.universal_id
        qty = req_item.quantity
        best_offer = None

        for key, inv in store_indexes.items():
            if uid in inv:
                unit_price = get_effective_price(inv[uid])
                if best_offer is None or unit_price < best_offer["unit_price_aed"]:
                    best_offer = {
                        "store_key": key,
                        "unit_price_aed": unit_price,
                        "item": inv[uid],
                    }

        if best_offer is None:
            unmatched_items.append(uid)
            continue

        s_key = best_offer["store_key"]
        line_total = round(best_offer["unit_price_aed"] * qty, 2)
        multi_store_total += line_total

        if s_key not in split_plan:
            split_plan[s_key] = {
                **store_meta[s_key],
                "subtotal_aed": 0.0,
                "items": [],
            }

        split_plan[s_key]["subtotal_aed"] = round(split_plan[s_key]["subtotal_aed"] + line_total, 2)
        split_plan[s_key]["items"].append({
            "universal_id": uid,
            "item_name_en": best_offer["item"]["item_name_en"],
            "item_name_ar": best_offer["item"].get("item_name_ar"),
            "quantity": qty,
            "unit_price_aed": best_offer["unit_price_aed"],
            "line_total_aed": line_total,
            "is_promo": best_offer["item"].get("promo_price_aed") is not None,
        })

    multi_store_total = round(multi_store_total, 2)
    single_total = best_single_store["total_aed"] if best_single_store else 0.0
    savings_aed = round(max(0.0, single_total - multi_store_total), 2)
    savings_pct = round((savings_aed / single_total) * 100, 1) if single_total > 0 else 0.0

    recommend_split = (
        len(split_plan) > 1
        and savings_aed >= request.min_split_savings_aed
        and (best_single_store is not None and best_single_store["complete_basket"])
    )

    return {
        "summary": {
            "recommended_strategy": "MULTI_STORE_SPLIT" if recommend_split else "SINGLE_STORE_ONE_STOP",
            "best_single_store_total_aed": single_total,
            "multi_store_split_total_aed": multi_store_total,
            "net_savings_aed": savings_aed,
            "net_savings_percent": savings_pct,
            "stores_involved_in_split": len(split_plan),
            "unmatched_items": unmatched_items,
        },
        "best_single_store": best_single_store,
        "all_single_store_rankings": single_store_options,
        "multi_store_split_breakdown": list(split_plan.values()),
    }
```

### Wire into `backend/main.py`
```python
from smart_basket import smart_basket_router, optimize_basket, SmartBasketRequest

@app.post("/api/v1/basket/optimize")
async def run_smart_basket(request: SmartBasketRequest):
    return optimize_basket(LIVE_CATALOG_DB, request)
```

---

## 2. Frontend: React Smart Basket Comparison Widget (`frontend/SmartBasketWidget.tsx`)

Displays a clear side-by-side comparison card for shoppers showing **"One-Stop Shop Total"** vs. **"Smart Split Savings (AED)"**:

```tsx
import React, { useState } from "react";

interface BasketResult {
  summary: {
    recommended_strategy: string;
    best_single_store_total_aed: number;
    multi_store_split_total_aed: number;
    net_savings_aed: number;
    net_savings_percent: number;
    stores_involved_in_split: number;
  };
  best_single_store: any;
  multi_store_split_breakdown: any[];
}

export default function SmartBasketWidget() {
  const [emirate, setEmirate] = useState("Sharjah");
  const [result, setResult] = useState<BasketResult | null>(null);
  const [loading, setLoading] = useState(false);

  // Sample basket matching your demo CSV barcodes
  const sampleBasket = [
    { universal_id: "6291003011234", quantity: 2 }, // Almarai Milk 2L
    { universal_id: "6291003024567", quantity: 3 }, // Al Ain Water 6x1.5L
    { universal_id: "8901058851234", quantity: 1 }, // India Gate Basmati 5kg
    { universal_id: "6294003539012", quantity: 2 }, // Noor Sunflower Oil 1.5L
    { universal_id: "6291100128765", quantity: 1 }, // Lipton Tea 100s
  ];

  const calculateSmartBasket = async () => {
    setLoading(true);
    const res = await fetch("http://localhost:8000/api/v1/basket/optimize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        emirate,
        min_split_savings_aed: 5.0,
        items: sampleBasket,
      }),
    });
    const data = await res.json();
    setResult(data);
    setLoading(false);
  };

  return (
    <div style={{ maxWidth: 850, margin: "2rem auto", fontFamily: "sans-serif", padding: "1.5rem", border: "1px solid #cbd5e1", borderRadius: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
        <div>
          <h2 style={{ margin: 0, color: "#0f172a" }}>Smart Basket Optimizer</h2>
          <p style={{ margin: "4px 0 0", color: "#64748b", fontSize: 14 }}>Compare single-store convenience vs. multi-store maximum AED savings</p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <select value={emirate} onChange={(e) => setEmirate(e.target.value)} style={{ padding: "8px 12px", borderRadius: 6 }}>
            <option value="">All 7 Emirates</option>
            <option value="Dubai">Dubai</option>
            <option value="Abu Dhabi">Abu Dhabi</option>
            <option value="Sharjah">Sharjah</option>
          </select>
          <button
            onClick={calculateSmartBasket}
            disabled={loading}
            style={{ background: "#10b981", color: "#fff", border: "none", padding: "8px 16px", borderRadius: 6, fontWeight: "bold", cursor: "pointer" }}
          >
            {loading ? "Calculating..." : "Optimize My Basket"}
          </button>
        </div>
      </div>

      {result && (
        <div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem", marginBottom: "1.5rem" }}>
            <div style={{ padding: "1rem", borderRadius: 8, background: "#f8fafc", border: "1px solid #cbd5e1" }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: "#475569" }}>OPTION 1: ONE-STOP SHOPPING</span>
              <h3 style={{ margin: "6px 0", fontSize: 22, color: "#0f172a" }}>
                AED {result.summary.best_single_store_total_aed.toFixed(2)}
              </h3>
              <p style={{ margin: 0, fontSize: 13, color: "#334155" }}>
                Buy everything at <strong>{result.best_single_store?.merchant_name}</strong>
              </p>
            </div>

            <div style={{ padding: "1rem", borderRadius: 8, background: "#ecfdf5", border: "2px solid #10b981" }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: "#047857" }}>
                OPTION 2: SMART SPLIT ({result.summary.stores_involved_in_split} STORES)
              </span>
              <h3 style={{ margin: "6px 0", fontSize: 22, color: "#047857" }}>
                AED {result.summary.multi_store_split_total_aed.toFixed(2)}
              </h3>
              <p style={{ margin: 0, fontSize: 13, color: "#065f46", fontWeight: 600 }}>
                Save AED {result.summary.net_savings_aed.toFixed(2)} ({result.summary.net_savings_percent}% off)
              </p>
            </div>
          </div>

          <h4 style={{ color: "#0f172a", marginBottom: 8 }}>Recommended Split Shopping List</h4>
          {result.multi_store_split_breakdown.map((store) => (
            <div key={store.branch_id + store.merchant_id} style={{ border: "1px solid #e2e8f0", borderRadius: 6, padding: "0.85rem", marginBottom: "0.75rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontWeight: "bold", marginBottom: 6 }}>
                <span>{store.merchant_name} ({store.emirate})</span>
                <span style={{ color: "#047857" }}>Subtotal: AED {store.subtotal_aed.toFixed(2)}</span>
              </div>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: "#334155" }}>
                {store.items.map((item: any) => (
                  <li key={item.universal_id}>
                    {item.item_name_en} (x{item.quantity}) — <strong>AED {item.line_total_aed.toFixed(2)}</strong>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
```
