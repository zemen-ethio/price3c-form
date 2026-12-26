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
    <div className="space-y-8">
      <section className="space-y-3 pt-2">
        <p className="text-center text-[13px] font-semibold uppercase tracking-[0.18em] text-[#B8C5DB]">Live Price Intelligence</p>
        <h1 className="section-title text-[32px] sm:text-[40px]">Compare prices across UAE stores</h1>
        <p className="section-subtitle">
          Search by name, barcode, or part number. Filter by Emirate and vertical. Every price shows its last verified time so you can trust what you see.
        </p>
      </section>

      <section className="glass-card p-6 sm:p-8">
        <p className="text-center text-[12px] font-semibold uppercase tracking-[0.2em] text-[#B8C5DB] mb-3">The 3Cs for Retailers</p>
        <h2 className="text-[30px] sm:text-[36px] font-bold text-white text-center leading-[1.2]">
          Cost. <span className="text-[#9FD6FF]">Customer.</span> Competition.
        </h2>
        <p className="text-[15px] text-[#B8C5DB] text-center mt-3 max-w-2xl mx-auto">
          Set a price that covers your costs and suits your market.
        </p>
        <div className="grid gap-4 md:grid-cols-3 mt-8">
          {[
            { step: '1', title: 'Cost', text: 'Add product cost, overhead, delivery and fees to find your minimum price.' },
            { step: '2', title: 'Customer', text: 'Identify your buyers and what they are willing to pay.' },
            { step: '3', title: 'Competition', text: 'Check comparable prices at www.price3c.com/sellers.' },
            { step: '4', title: 'Set price', text: 'Choose a price above your minimum, state whether VAT is included, and review it weekly.' },
          ].map((item) => (
            <div key={item.title} className="glass-panel p-5">
              <div className="flex items-center gap-3 mb-3">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-full border-2 border-white/70 text-white text-[14px] font-bold">{item.step}</span>
                <h3 className="text-[20px] font-semibold text-white">{item.title}</h3>
              </div>
              <p className="text-[14px] leading-[1.6] text-[#B8C5DB]">{item.text}</p>
            </div>
          ))}
        </div>
        <p className="mt-6 text-[13px] text-[#B8C5DB] text-center">Both slogans use three words starting with C, which ties them to the <span className="text-white font-semibold">3C</span> in <span className="text-white font-semibold">price3c</span>.</p>
      </section>

      <section className="glass-card p-5 sm:p-6">
        <div className="grid gap-3 md:grid-cols-5">
          <div className="md:col-span-2">
            <label className="label-text mb-2 block">Search product</label>
            <input className="field-input" placeholder="Search name / barcode / part no" value={q} onChange={e=>setQ(e.target.value)} />
          </div>
          <div>
            <label className="label-text mb-2 block">Exact ID</label>
            <input className="field-input" placeholder="Barcode / part no" value={barcode} onChange={e=>setBarcode(e.target.value)} />
          </div>
          <div>
            <label className="label-text mb-2 block">Vertical</label>
            <select className="field-input" value={vertical} onChange={e=>setVertical(e.target.value)}>
              <option value="">All verticals</option>
              <option value="SUPERMARKET">Supermarket</option>
              <option value="AUTO_PARTS">Auto parts</option>
              <option value="KITCHEN_APPLIANCES">Kitchen &amp; appliances</option>
            </select>
          </div>
          <div>
            <label className="label-text mb-2 block">Emirate</label>
            <select className="field-input" value={emirate} onChange={e=>setEmirate(e.target.value)}>
              <option value="">All Emirates</option>
              {['Dubai','Abu Dhabi','Sharjah','Ajman','Ras Al Khaimah','Fujairah','Umm Al Quwain'].map(e=><option key={e} value={e}>{e}</option>)}
            </select>
          </div>
        </div>
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[14px] text-[#B8C5DB]">Tip: use barcode for the most accurate match across stores.</p>
          <button onClick={search} className="btn-primary min-w-[160px]">Search prices</button>
        </div>
      </section>

      <div className="flex items-center justify-between gap-4 px-1">
        <p className="text-[14px] font-medium text-[#B8C5DB]">{msg || 'Ready to search.'}</p>
        {results.length > 0 && <span className="pill pill-ok">Live results</span>}
      </div>

      <section className="glass-card overflow-hidden">
        <div className="overflow-auto">
          <table className="table-glass min-w-full">
            <thead>
              <tr>
                <th>Item</th>
                <th>Brand</th>
                <th>Store</th>
                <th>Emirate</th>
                <th>Price (AED)</th>
                <th>Last verified</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r:any)=> (
                <tr key={r.offer_id}>
                  <td>
                    <div className="font-semibold text-white">{r.item_name_en}</div>
                    <div className="mt-1 text-[12px] text-[#B8C5DB]">{r.universal_id} {r.is_demo && <span className="pill pill-warn ml-2">Demo</span>}</div>
                  </td>
                  <td>{r.brand || <span className="text-[#B8C5DB]">-</span>}</td>
                  <td>
                    <div className="font-medium text-white">{r.merchant_name}</div>
                    <div className="mt-1 text-[12px] text-[#B8C5DB]">{r.branch_name}</div>
                  </td>
                  <td>{r.emirate}</td>
                  <td>
                    {r.promo_price_aed ? (
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[16px] font-semibold text-white">{r.promo_price_aed.toFixed(2)}</span>
                          <span className="text-[12px] text-[#B8C5DB] line-through">{r.regular_price_aed.toFixed(2)}</span>
                          <span className="pill pill-ok">Promo</span>
                        </div>
                      </div>
                    ) : (
                      <span className="text-[16px] font-semibold text-white">{r.regular_price_aed.toFixed(2)}</span>
                    )}
                    {r.is_stale && <div className="mt-1"><span className="pill pill-warn">Stale</span></div>}
                  </td>
                  <td className="text-[13px] text-[#D7E2F5]">{r.last_verified_at ? new Date(r.last_verified_at).toLocaleString() : '-'}</td>
                  <td>
                    <a className="text-link" href={`${API_BASE.replace('/api/v1','')}/api/v1/leads/whatsapp/${r.offer_id}`} target="_blank" rel="noreferrer">WhatsApp store</a>
                  </td>
                </tr>
              ))}
              {results.length===0 && (
                <tr>
                  <td className="px-4 py-10 text-center text-[#B8C5DB]" colSpan={7}>
                    <div className="mx-auto max-w-md space-y-2">
                      <p className="text-[18px] font-semibold text-white">No results yet</p>
                      <p className="text-[14px] leading-[1.5]">Load demo data via the Merchant Portal or run the seed script, then search by product name or barcode.</p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
