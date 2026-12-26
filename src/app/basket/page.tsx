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
  return <div className="space-y-4">
    <h1 className="text-2xl font-bold">Smart Basket</h1>
    <p className="text-sm text-slate-600">Compares complete-basket single-store total vs split across at most stores needed. Shows no savings when no single store has all items.</p>
    <div className="grid md:grid-cols-3 gap-2">
      <select className="border rounded px-3 py-2" value={emirate} onChange={e=>setEmirate(e.target.value)}>{['','Dubai','Abu Dhabi','Sharjah','Ajman','Ras Al Khaimah','Fujairah','Umm Al Quwain'].map(v=><option key={v} value={v}>{v||'All Emirates'}</option>)}</select>
      <input className="border rounded px-3 py-2" type="number" step="0.01" value={minSaving} onChange={e=>setMinSaving(Number(e.target.value))} placeholder="Min split saving AED" />
      <button onClick={run} className="bg-emerald-600 text-white rounded px-4 py-2">Optimize</button>
    </div>
    <textarea className="w-full border rounded p-2 font-mono text-xs h-48" value={items} onChange={e=>setItems(e.target.value)} />
    {err && <div className="text-red-600 text-sm">{err}</div>}
    {result && <div className="space-y-3">
      <div className="grid md:grid-cols-3 gap-3">
        <div className="bg-white border rounded p-4"><div className="text-xs text-slate-500">Best single store</div><div className="text-xl font-bold">{result.summary.best_single_store_total_aed ?? 'N/A'} AED</div><div className="text-sm">{result.best_single_store?.merchant_name || 'No store has all items'}</div></div>
        <div className="bg-white border rounded p-4"><div className="text-xs text-slate-500">Split total</div><div className="text-xl font-bold">{result.summary.multi_store_split_total_aed ?? 'N/A'} AED</div><div className="text-sm">{result.summary.stores_involved_in_split} store(s)</div></div>
        <div className="bg-white border rounded p-4"><div className="text-xs text-slate-500">Net savings</div><div className="text-xl font-bold text-emerald-700">{result.summary.net_savings_aed ?? 'N/A'} AED</div><div className="text-sm">{result.summary.recommended_strategy}</div></div>
      </div>
      <pre className="bg-slate-900 text-slate-100 p-3 rounded text-xs overflow-auto">{JSON.stringify(result, null, 2)}</pre>
    </div>}
  </div>;
}
