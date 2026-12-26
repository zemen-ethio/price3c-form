# UAE PriceCompare — Merchant Competitor Price Intelligence Module (FastAPI + React)

This module powers your **#1 B2B Sales Hook** when pitching retail directors and category managers in the UAE: **Free Market Price Benchmarking**. 

When a retailer shares their POS price list with you, they unlock a private analytics dashboard showing exactly how their catalog stacks up against anonymized market averages in their Emirate—without ever exposing individual competitor names unfairly.

---

## 1. Backend: Merchant Benchmarking Endpoint (`backend/merchant_analytics.py`)

Add this router to your FastAPI backend (`main.py` via `app.include_router(analytics_router)`):

```python
from typing import Dict, List, Optional
from fastapi import APIRouter, HTTPException

analytics_router = APIRouter(prefix="/api/v1/merchant/analytics", tags=["Merchant Intelligence"])


def effective_price(item: dict) -> float:
    promo = item.get("promo_price_aed")
    reg = item.get("regular_price_aed")
    return float(promo) if (promo is not None and promo > 0) else float(reg)


def generate_benchmark_report(
    catalog_db: List[dict],
    merchant_id: str,
    branch_id: str,
    emirate_filter: Optional[str] = None,
) -> dict:
    # 1. Locate target merchant catalog
    target_store = next(
        (s for s in catalog_db if s["merchant_id"] == merchant_id and s["branch_id"] == branch_id),
        None,
    )
    if not target_store:
        raise HTTPException(status_code=404, detail="Merchant branch feed not found.")

    vertical = target_store["vertical"]

    # 2. Aggregate market prices per universal_id across peer stores in the same vertical
    market_prices: Dict[str, List[float]] = {}
    for store in catalog_db:
        if store["vertical"] != vertical:
            continue
        if emirate_filter and store.get("emirate", "").lower() != emirate_filter.lower():
            continue
        for item in store.get("items", []):
            uid = item["universal_id"]
            market_prices.setdefault(uid, []).append(effective_price(item))

    # 3. Compare each item in the target merchant's catalog against market benchmarks
    cheapest_count = 0
    competitive_count = 0
    overpriced_count = 0
    unmatched_count = 0
    item_benchmarks = []

    for item in target_store.get("items", []):
        uid = item["universal_id"]
        my_price = effective_price(item)
        prices = market_prices.get(uid, [my_price])

        if len(prices) <= 1:
            unmatched_count += 1
            status = "EXCLUSIVE_SKU"
            market_min = my_price
            market_avg = my_price
            market_max = my_price
            diff_pct = 0.0
        else:
            market_min = round(min(prices), 2)
            market_avg = round(sum(prices) / len(prices), 2)
            market_max = round(max(prices), 2)
            diff_pct = round(((my_price - market_avg) / market_avg) * 100, 1)

            if my_price <= market_min:
                cheapest_count += 1
                status = "MARKET_LEADER_LOWEST"
            elif my_price <= market_avg:
                competitive_count += 1
                status = "BELOW_MARKET_AVG"
            else:
                overpriced_count += 1
                status = "ABOVE_MARKET_AVG"

        item_benchmarks.append({
            "universal_id": uid,
            "item_name_en": item["item_name_en"],
            "brand": item.get("brand", "Generic"),
            "your_price_aed": round(my_price, 2),
            "market_lowest_aed": market_min,
            "market_avg_aed": market_avg,
            "market_highest_aed": market_max,
            "variance_vs_avg_pct": diff_pct,
            "competitor_count": len(prices),
            "position_status": status,
        })

    # Sort so items priced highest above market average appear first (actionable insights)
    item_benchmarks.sort(key=lambda x: x["variance_vs_avg_pct"], reverse=True)
    matched_total = cheapest_count + competitive_count + overpriced_count
    competitiveness_score = (
        round(((cheapest_count + competitive_count) / matched_total) * 100, 1)
        if matched_total > 0
        else 100.0
    )

    return {
        "merchant_name": target_store["merchant_name"],
        "emirate": target_store["emirate"],
        "vertical": vertical,
        "summary_kpis": {
            "total_skus_analyzed": len(target_store.get("items", [])),
            "price_competitiveness_score_pct": competitiveness_score,
            "market_leader_lowest_skus": cheapest_count,
            "below_market_avg_skus": competitive_count,
            "above_market_avg_skus": overpriced_count,
            "exclusive_unmatched_skus": unmatched_count,
        },
        "items": item_benchmarks,
    }
```

### Wire into `backend/main.py`
```python
from merchant_analytics import generate_benchmark_report

@app.get("/api/v1/merchant/analytics/benchmark")
async def get_merchant_benchmark(merchant_id: str = "AE-DEMO-001", branch_id: str = "BR-MAIN", emirate: str = ""):
    return generate_benchmark_report(LIVE_CATALOG_DB, merchant_id, branch_id, emirate or None)
```

---

## 2. Frontend: React Merchant Intelligence Dashboard (`frontend/MerchantBenchmarkDashboard.tsx`)

Show this clean executive dashboard on your tablet during store owner meetings:

```tsx
import React, { useEffect, useState } from "react";

export default function MerchantBenchmarkDashboard({ merchantId = "AE-DEMO-001", branchId = "BR-MAIN" }) {
  const [report, setReport] = useState<any>(null);

  useEffect(() => {
    fetch(`http://localhost:8000/api/v1/merchant/analytics/benchmark?merchant_id=${merchantId}&branch_id=${branchId}`)
      .then((res) => res.json())
      .then((data) => setReport(data));
  }, [merchantId, branchId]);

  if (!report || !report.summary_kpis) {
    return <div style={{ padding: "2rem" }}>Upload a catalog first to generate Market Price Intelligence...</div>;
  }

  const kpis = report.summary_kpis;

  return (
    <div style={{ maxWidth: 980, margin: "2rem auto", fontFamily: "sans-serif", padding: "1.5rem", border: "1px solid #cbd5e1", borderRadius: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.25rem" }}>
        <div>
          <span style={{ background: "#ecfdf5", color: "#047857", padding: "4px 10px", borderRadius: 99, fontSize: 12, fontWeight: 700 }}>
            COMPLIMENTARY PARTNER INTELLIGENCE
          </span>
          <h2 style={{ margin: "6px 0 0", color: "#0f172a" }}>{report.merchant_name} — Market Price Benchmark</h2>
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={{ fontSize: 12, color: "#64748b" }}>PRICE COMPETITIVENESS SCORE</div>
          <div style={{ fontSize: 28, fontWeight: 800, color: "#10b981" }}>{kpis.price_competitiveness_score_pct}%</div>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "0.85rem", marginBottom: "1.5rem" }}>
        <div style={{ background: "#ecfdf5", padding: "0.9rem", borderRadius: 8, border: "1px solid #a7f3d0" }}>
          <div style={{ fontSize: 12, color: "#065f46", fontWeight: 700 }}>LOWEST IN MARKET</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: "#047857" }}>{kpis.market_leader_lowest_skus} SKUs</div>
        </div>
        <div style={{ background: "#f0fdf4", padding: "0.9rem", borderRadius: 8, border: "1px solid #bbf7d0" }}>
          <div style={{ fontSize: 12, color: "#166534", fontWeight: 700 }}>BELOW MARKET AVG</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: "#15803d" }}>{kpis.below_market_avg_skus} SKUs</div>
        </div>
        <div style={{ background: "#fffbeb", padding: "0.9rem", borderRadius: 8, border: "1px solid #fde68a" }}>
          <div style={{ fontSize: 12, color: "#92400e", fontWeight: 700 }}>ABOVE MARKET AVG</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: "#b45309" }}>{kpis.above_market_avg_skus} SKUs</div>
        </div>
        <div style={{ background: "#f8fafc", padding: "0.9rem", borderRadius: 8, border: "1px solid #cbd5e1" }}>
          <div style={{ fontSize: 12, color: "#475569", fontWeight: 700 }}>TOTAL CATALOG</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: "#0f172a" }}>{kpis.total_skus_analyzed} SKUs</div>
        </div>
      </div>

      {/* SKU-Level Actionable Pricing Table */}
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
        <thead>
          <tr style={{ background: "#0f172a", color: "#fff", textAlign: "left" }}>
            <th style={{ padding: 10 }}>Barcode / SKU</th>
            <th style={{ padding: 10 }}>Product Name</th>
            <th style={{ padding: 10 }}>Your Price</th>
            <th style={{ padding: 10 }}>Market Lowest</th>
            <th style={{ padding: 10 }}>Market Avg</th>
            <th style={{ padding: 10 }}>Variance</th>
            <th style={{ padding: 10 }}>Market Position</th>
          </tr>
        </thead>
        <tbody>
          {report.items.map((row: any) => (
            <tr key={row.universal_id} style={{ borderBottom: "1px solid #e2e8f0" }}>
              <td style={{ padding: 10, fontFamily: "monospace" }}>{row.universal_id}</td>
              <td style={{ padding: 10 }}>{row.item_name_en}</td>
              <td style={{ padding: 10, fontWeight: 700 }}>AED {row.your_price_aed.toFixed(2)}</td>
              <td style={{ padding: 10 }}>AED {row.market_lowest_aed.toFixed(2)}</td>
              <td style={{ padding: 10 }}>AED {row.market_avg_aed.toFixed(2)}</td>
              <td style={{ padding: 10, color: row.variance_vs_avg_pct > 0 ? "#dc2626" : "#059669", fontWeight: 600 }}>
                {row.variance_vs_avg_pct > 0 ? `+${row.variance_vs_avg_pct}%` : `${row.variance_vs_avg_pct}%`}
              </td>
              <td style={{ padding: 10 }}>
                <span
                  style={{
                    padding: "3px 8px",
                    borderRadius: 4,
                    fontSize: 11,
                    fontWeight: 700,
                    background:
                      row.position_status === "MARKET_LEADER_LOWEST"
                        ? "#d1fae5"
                        : row.position_status === "ABOVE_MARKET_AVG"
                        ? "#fee2e2"
                        : "#e0f2fe",
                    color:
                      row.position_status === "MARKET_LEADER_LOWEST"
                        ? "#065f46"
                        : row.position_status === "ABOVE_MARKET_AVG"
                        ? "#991b1b"
                        : "#075985",
                  }}
                >
                  {row.position_status.replaceAll("_", " ")}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
```
