"use client";
import { useState } from 'react';
import { api } from '@/lib/api';

const SAMPLE = [
  { universal_id: "6291003011234", quantity: 2 },
  { universal_id: "6291003024567", quantity: 3 },
  { universal_id: "8901058851234", quantity: 1 },
  { universal_id: "6294003539012", quantity: 2 },
  { universal_id: "6291100128765", quantity: 1 },
];

export default function BasketPage() {
  const [emirate, setEmirate] = useState('Sharjah');
  const [minSaving, setMinSaving] = useState(5);
  const [items, setItems] = useState(JSON.stringify(SAMPLE, null, 2));
  const [result, setResult] = useState<any>(null);
  const [err, setErr] = useState('');
  async function run() {
    setErr('');
    try {
      const body = { emirate: emirate || null, min_split_savings_aed: Number(minSaving), items: JSON.parse(items) };
      setResult(await api('/basket/optimize', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(body) }));
    } catch(e:any){ setErr(e.message); }
  }
  return <div className="space-y-8">
    <section className="space-y-3 pt-2">
      <p className="text-center text-[13px] font-semibold uppercase tracking-[0.18em] text-[#B8C5DB]">Savings Engine</p>
      <h1 className="section-title text-[32px] sm:text-[40px]">Smart Basket</h1>
      <p className="section-subtitle">Compare a complete single-store basket against a split across the fewest stores needed. We show no savings when no single store has all items.</p>
    </section>

    <section className="glass-card p-5 sm:p-6 space-y-4">
      <div className="grid gap-3 md:grid-cols-3">
        <div>
          <label className="label-text mb-2 block">Emirate</label>
          <select className="field-input" value={emirate} onChange={e=>setEmirate(e.target.value)}>{['','Dubai','Abu Dhabi','Sharjah','Ajman','Ras Al Khaimah','Fujairah','Umm Al Quwain'].map(v=><option key={v} value={v}>{v||'All Emirates'}</option>)}</select>
        </div>
        <div>
          <label className="label-text mb-2 block">Min split saving (AED)</label>
          <input className="field-input" type="number" step="0.01" value={minSaving} onChange={e=>setMinSaving(Number(e.target.value))} placeholder="5.00" />
        </div>
        <div className="flex items-end">
          <button onClick={run} className="btn-primary w-full">Optimize basket</button>
        </div>
      </div>
      <div>
        <label className="label-text mb-2 block">Basket items (JSON)</label>
        <textarea className="field-input min-h-[220px] font-mono text-[13px] leading-[1.6]" value={items} onChange={e=>setItems(e.target.value)} />
        <p className="mt-2 text-[13px] text-[#B8C5DB]">Provide <span className="font-semibold text-white">universal_id</span> and <span className="font-semibold text-white">quantity</span> for each item.</p>
      </div>
      {err && <div className="msg-block border-[rgba(251,191,36,0.35)] text-[#FDE68A]">{err}</div>}
    </section>

    {result && <section className="space-y-4">
      <div className="grid gap-4 md:grid-cols-3">
        <div className="glass-card p-5">
          <div className="text-[13px] font-medium text-[#B8C5DB]">Best single store</div>
          <div className="mt-2 text-[28px] font-bold text-white">{result.summary.best_single_store_total_aed ?? 'N/A'} <span className="text-[16px] font-semibold text-[#B8C5DB]">AED</span></div>
          <div className="mt-2 text-[14px] text-[#D7E2F5]">{result.best_single_store?.merchant_name || 'No store has all items'}</div>
        </div>
        <div className="glass-card p-5">
          <div className="text-[13px] font-medium text-[#B8C5DB]">Split total</div>
          <div className="mt-2 text-[28px] font-bold text-white">{result.summary.multi_store_split_total_aed ?? 'N/A'} <span className="text-[16px] font-semibold text-[#B8C5DB]">AED</span></div>
          <div className="mt-2 text-[14px] text-[#D7E2F5]">{result.summary.stores_involved_in_split} store(s)</div>
        </div>
        <div className="glass-card p-5">
          <div className="text-[13px] font-medium text-[#B8C5DB]">Net savings</div>
          <div className="mt-2 text-[28px] font-bold text-[#A7F3D0]">{result.summary.net_savings_aed ?? 'N/A'} <span className="text-[16px] font-semibold text-[#B8C5DB]">AED</span></div>
          <div className="mt-2"><span className="pill">{result.summary.recommended_strategy}</span></div>
        </div>
      </div>
      <div className="glass-card p-4 sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-[20px] font-semibold text-white">Optimization details</h2>
          <span className="text-[13px] text-[#B8C5DB]">Raw response</span>
        </div>
        <pre className="msg-block max-h-[420px] text-[12px] leading-[1.6]">{JSON.stringify(result, null, 2)}</pre>
      </div>
    </section>}
  </div>;
}
