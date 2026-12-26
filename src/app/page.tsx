"use client";
import { useState } from 'react';
import { api, API_BASE } from '@/lib/api';

export default function Home() {
  const [q, setQ] = useState('');
  const [barcode, setBarcode] = useState('');
  const [emirate, setEmirate] = useState('');
  const [vertical, setVertical] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [msg, setMsg] = useState('');

  async function search() {
    setMsg('Loading...');
    try {
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (barcode) params.set('barcode', barcode);
      if (vertical) params.set('vertical', vertical);
      if (emirate) params.set('emirate', emirate);
      const data = await api(`/search?${params.toString()}`);
      setResults(data.results || []);
      setMsg(`${data.count || 0} results`);
    } catch (e:any) { setMsg(e.message); }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Compare prices across UAE stores</h1>
      <p className="text-sm text-slate-600">Search by name, barcode, or part number. Filter by Emirate and vertical. Every price shows last verified time.</p>
      <div className="grid md:grid-cols-5 gap-2">
        <input className="border rounded px-3 py-2 md:col-span-2" placeholder="Search name / barcode / part no" value={q} onChange={e=>setQ(e.target.value)} />
        <input className="border rounded px-3 py-2" placeholder="Barcode/Part no (exact)" value={barcode} onChange={e=>setBarcode(e.target.value)} />
        <select className="border rounded px-3 py-2" value={vertical} onChange={e=>setVertical(e.target.value)}>
          <option value="">All verticals</option>
          <option value="SUPERMARKET">Supermarket</option>
          <option value="AUTO_PARTS">Auto parts</option>
          <option value="KITCHEN_APPLIANCES">Kitchen & appliances</option>
        </select>
        <select className="border rounded px-3 py-2" value={emirate} onChange={e=>setEmirate(e.target.value)}>
          <option value="">All Emirates</option>
          {['Dubai','Abu Dhabi','Sharjah','Ajman','Ras Al Khaimah','Fujairah','Umm Al Quwain'].map(e=><option key={e} value={e}>{e}</option>)}
        </select>
      </div>
      <button onClick={search} className="bg-emerald-600 text-white px-4 py-2 rounded">Search</button>
      <div className="text-sm text-slate-500">{msg}</div>
      <div className="overflow-auto bg-white border rounded">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-100"><tr>
            <th className="p-2 text-left">Item</th><th className="p-2">Brand</th><th className="p-2">Store</th><th className="p-2">Emirate</th><th className="p-2">Price (AED)</th><th className="p-2">Last verified</th><th className="p-2">Action</th>
          </tr></thead>
          <tbody>
            {results.map((r:any)=> (
              <tr key={r.offer_id} className="border-t">
                <td className="p-2"><div className="font-medium">{r.item_name_en}</div><div className="text-xs text-slate-500">{r.universal_id} {r.is_demo && <span className="ml-2 text-amber-700">(Demo)</span>}</div></td>
                <td className="p-2 text-center">{r.brand || '-'}</td>
                <td className="p-2 text-center">{r.merchant_name}<div className="text-xs text-slate-500">{r.branch_name}</div></td>
                <td className="p-2 text-center">{r.emirate}</td>
                <td className="p-2 text-center">{r.promo_price_aed ? <span><span className="font-semibold text-emerald-700">{r.promo_price_aed.toFixed(2)}</span> <span className="line-through text-xs text-slate-400">{r.regular_price_aed.toFixed(2)}</span> <span className="text-xs bg-emerald-100 text-emerald-800 px-1 rounded">Promo</span></span> : <span className="font-semibold">{r.regular_price_aed.toFixed(2)}</span>}{r.is_stale && <div className="text-xs text-amber-700">Stale</div>}</td>
                <td className="p-2 text-center text-xs">{r.last_verified_at ? new Date(r.last_verified_at).toLocaleString() : '-'}</td>
                <td className="p-2 text-center"><a className="text-emerald-700 underline" href={`${API_BASE.replace('/api/v1','')}/api/v1/leads/whatsapp/${r.offer_id}`} target="_blank">WhatsApp store</a></td>
              </tr>
            ))}
            {results.length===0 && <tr><td className="p-4 text-slate-500" colSpan={7}>No results yet. Load demo data via Merchant Portal or seed script.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
