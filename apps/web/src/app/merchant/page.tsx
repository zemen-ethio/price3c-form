"use client";
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { createClient as createSupabaseClient } from '@/lib/supabase/client';

export default function MerchantPage() {
  const router = useRouter();
  const [authChecked, setAuthChecked] = useState(false);
  const [me, setMe] = useState<any>(null);
  const [msg, setMsg] = useState('');
  const [branches, setBranches] = useState<any[]>([]);
  const [branchName, setBranchName] = useState('Main Branch');
  const [emirate, setEmirate] = useState('Sharjah');
  const [file, setFile] = useState<File | null>(null);
  const [vertical, setVertical] = useState('SUPERMARKET');
  const [idType, setIdType] = useState('EAN_UPC');
  const [map, setMap] = useState('{"universal_id":"POS_BARCODE","item_name_en":"ITEM_DESC_EN","item_name_ar":"ITEM_DESC_AR","brand":"BRAND_NAME","regular_price_aed":"SELLING_PRICE_AED","promo_price_aed":"OFFER_PRICE"}');
  const [branchId, setBranchId] = useState('');
  const [runs, setRuns] = useState<any[]>([]);
  const [fullUpload, setFullUpload] = useState(false);

  async function load() {
    try {
      const b = await api('/merchant/branches');
      setBranches(b);
      if (b[0] && !branchId) setBranchId(b[0].id);
      setRuns(await api('/merchant/runs'));
    } catch {}
  }

  useEffect(() => {
    (async () => {
      try {
        const supabase = createSupabaseClient();
        if (supabase) {
          const { data: { user } } = await supabase.auth.getUser();
          if (user) {
            const role = (user.app_metadata?.role || user.user_metadata?.role || 'merchant').toString();
            if (role === 'admin') { router.replace('/admin'); return; }
            setMe({ email: user.email, role, merchant: { name: user.user_metadata?.merchant_name || 'Merchant', status: user.user_metadata?.merchant_status || 'pending' } });
            setAuthChecked(true);
            await load();
            return;
          }
        }
        const m = await api('/auth/me');
        if (m?.role !== 'merchant') { router.replace('/login?role=merchant&next=/merchant'); return; }
        setMe(m);
        setAuthChecked(true);
        await load();
      } catch {
        router.replace('/login?role=merchant&next=/merchant');
      }
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function logout() {
    try { const supabase = createSupabaseClient(); if (supabase) await supabase.auth.signOut(); } catch {}
    try { await api('/auth/logout', { method: 'POST' }); } catch {}
    router.replace('/login?role=merchant');
  }

  async function createBranch() {
    try {
      await api('/merchant/branches', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: branchName, emirate }) });
      setMsg('Branch created.');
      await load();
    } catch (e: any) { setMsg(e.message); }
  }

  async function publish() {
    if (!file || !branchId) return setMsg('Pick a branch and a CSV/XLSX file first.');
    const fd = new FormData();
    fd.append('branch_id', branchId);
    fd.append('vertical', vertical);
    fd.append('id_type', idType);
    fd.append('column_map_json', map);
    fd.append('confirm_full_upload', fullUpload ? 'true' : 'false');
    fd.append('file', file);
    try {
      setMsg('Publishing...');
      const r = await api('/ingestion/publish', { method: 'POST', body: fd });
      setMsg(JSON.stringify(r, null, 2));
      await load();
    } catch (e: any) { setMsg(e.message); }
  }

  if (!authChecked) {
    return <div className="glass-card p-8 text-center text-[#B8C5DB]">Checking sign-in...</div>;
  }

  const status = me?.merchant?.status;
  const isApproved = status === 'approved';

  return <div className="space-y-8">
    <section className="space-y-3 pt-2">
      <p className="text-center text-[13px] font-semibold uppercase tracking-[0.18em] text-[#B8C5DB]">Merchant Workspace</p>
      <h1 className="section-title text-[32px] sm:text-[40px]">Merchant Portal</h1>
      <p className="section-subtitle">Create branches and publish your latest POS/barcode price list. Every publish updates the live price3c.com feed automatically.</p>
    </section>

    <section className="glass-card p-6 sm:p-7">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between mb-5">
        <div>
          <p className="text-[12px] font-semibold uppercase tracking-[0.2em] text-[#B8C5DB]">The 3Cs for Retailers</p>
          <h2 className="text-[28px] font-bold text-white mt-2">Cost. <span className="text-[#9FD6FF]">Customer.</span> Competition.</h2>
          <p className="text-[14px] text-[#B8C5DB] mt-2">Set a price that covers your costs and suits your market.</p>
        </div>
        <a className="text-link text-[14px] self-start sm:self-auto" href="https://www.price3c.com/sellers" target="_blank" rel="noreferrer">www.price3c.com/sellers</a>
      </div>
      <div className="grid gap-3 md:grid-cols-4">
        {[
          { step: '1', title: 'Cost', text: 'Add product cost, overhead, delivery and fees to find your minimum price.' },
          { step: '2', title: 'Customer', text: 'Identify your buyers and what they are willing to pay.' },
          { step: '3', title: 'Competition', text: 'Check comparable prices at www.price3c.com/sellers.' },
          { step: '4', title: 'Set price', text: 'Choose a price above your minimum, state whether VAT is included, and review it weekly.' },
        ].map((item) => (
          <div key={item.title} className="glass-panel p-4">
            <div className="flex items-center gap-2 mb-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border-2 border-white/70 text-white text-[12px] font-bold">{item.step}</span>
              <h3 className="text-[18px] font-semibold text-white">{item.title}</h3>
            </div>
            <p className="text-[13px] leading-[1.6] text-[#B8C5DB]">{item.text}</p>
          </div>
        ))}
      </div>
    </section>

    <section className="glass-card p-5 sm:p-6 space-y-4">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-[20px] font-semibold text-white">Signed in</h2>
          <p className="text-[14px] text-[#B8C5DB] mt-1">Managing: <span className="text-white font-semibold">{me?.merchant?.name || 'Merchant'}</span> ({me?.email})</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className={'pill ' + (isApproved ? 'pill-ok' : 'pill-warn')}>Status: {status || 'unknown'}</span>
          <button onClick={logout} className="btn-secondary">Sign out</button>
        </div>
      </div>
      {!isApproved && <div className="msg-block border-[rgba(251,191,36,0.35)] text-[#FDE68A]">Your merchant account is pending admin approval. You can set up branches now, but publishing will be enabled after approval.</div>}
    </section>

    <section className="glass-card p-5 sm:p-6 space-y-4">
      <div>
        <h2 className="text-[20px] font-semibold text-white">Branch setup</h2>
        <p className="text-[14px] text-[#B8C5DB] mt-1">Create one branch per physical store/location. You can manage 127+ stores across all chains.</p>
      </div>
      <div className="grid gap-3 md:grid-cols-4">
        <div>
          <label className="label-text mb-2 block">Branch name</label>
          <input className="field-input" value={branchName} onChange={e => setBranchName(e.target.value)} placeholder="Main Branch" />
        </div>
        <div>
          <label className="label-text mb-2 block">Emirate</label>
          <select className="field-input" value={emirate} onChange={e => setEmirate(e.target.value)}>{['Dubai', 'Abu Dhabi', 'Sharjah', 'Ajman', 'Ras Al Khaimah', 'Fujairah', 'Umm Al Quwain'].map(v => <option key={v}>{v}</option>)}</select>
        </div>
        <div className="flex items-end">
          <button onClick={createBranch} className="btn-secondary w-full">Create branch</button>
        </div>
        <div>
          <label className="label-text mb-2 block">Select branch</label>
          <select className="field-input" value={branchId} onChange={e => setBranchId(e.target.value)}><option value="">Select branch</option>{branches.map(b => <option key={b.id} value={b.id}>{b.name} ({b.emirate})</option>)}</select>
        </div>
      </div>
    </section>

    <section className="glass-card p-5 sm:p-6 space-y-4">
      <div>
        <h2 className="text-[20px] font-semibold text-white">Publish price list</h2>
        <p className="text-[14px] text-[#B8C5DB] mt-1">Upload a CSV/XLSX export from your POS/barcode system. Only mapped columns are imported; raw files are not stored.</p>
      </div>
      <div className="grid gap-3 md:grid-cols-4">
        <div>
          <label className="label-text mb-2 block">Vertical</label>
          <select className="field-input" value={vertical} onChange={e => setVertical(e.target.value)}><option value="SUPERMARKET">Supermarket</option><option value="AUTO_PARTS">Auto parts</option><option value="KITCHEN_APPLIANCES">Kitchen &amp; appliances</option></select>
        </div>
        <div>
          <label className="label-text mb-2 block">ID type</label>
          <select className="field-input" value={idType} onChange={e => setIdType(e.target.value)}><option value="EAN_UPC">EAN/UPC</option><option value="OEM_PART_NO">OEM Part No</option><option value="BRAND_MODEL_SKU">Brand Model SKU</option></select>
        </div>
        <div>
          <label className="label-text mb-2 block">Price file (CSV/XLSX)</label>
          <input className="field-input file:mr-3 file:rounded-md file:border-0 file:bg-white/10 file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-white hover:file:bg-white/15" type="file" accept=".csv,.xlsx,.xls" onChange={e => setFile(e.target.files?.[0] || null)} />
        </div>
        <div className="flex items-end">
          <button onClick={publish} className="btn-primary w-full">Publish prices</button>
        </div>
      </div>

      <label className="checkbox-row">
        <input type="checkbox" checked={fullUpload} onChange={e => setFullUpload(e.target.checked)} />
        <span>This is a <span className="font-semibold text-white">FULL price list</span> (mark items missing from this file as out of stock for this branch).</span>
      </label>

      <div className="glass-panel px-4 py-3 text-[13px] text-[#B8C5DB]">
        Live feed for <span className="font-semibold text-white">price3c.com</span>: <code className="rounded bg-[rgba(255,255,255,0.08)] px-1.5 py-0.5 text-white">/api/v1/price3c/feed</code> (JSON). Every publish updates this feed automatically.
      </div>

      <div>
        <label className="label-text mb-2 block">Column map (JSON)</label>
        <textarea className="field-input min-h-[120px] font-mono text-[13px] leading-[1.6]" value={map} onChange={e => setMap(e.target.value)} />
        <p className="mt-2 text-[13px] text-[#B8C5DB]">Keys: <span className="text-white">universal_id, item_name_en, item_name_ar, brand, regular_price_aed, promo_price_aed</span></p>
      </div>

      {msg && <pre className="msg-block text-[12px] leading-[1.6]">{msg}</pre>}
    </section>

    <section className="space-y-3">
      <div className="flex items-end justify-between gap-4 px-1">
        <div>
          <h2 className="text-[20px] font-semibold text-white">Recent ingestion runs</h2>
          <p className="text-[14px] text-[#B8C5DB]">Track uploads, publish counts, and skipped rows per branch.</p>
        </div>
        <span className="pill">{runs.length} runs</span>
      </div>
      <div className="glass-card overflow-hidden">
        <div className="overflow-auto">
          <table className="table-glass min-w-full">
            <thead><tr><th>Time</th><th>File</th><th>Status</th><th>Published</th><th>Skipped</th></tr></thead>
            <tbody>
              {runs.map(r => (
                <tr key={r.id}>
                  <td className="text-[#D7E2F5]">{new Date(r.created_at).toLocaleString()}</td>
                  <td className="font-medium text-white">{r.filename}</td>
                  <td><span className={'pill ' + (r.status === 'published' ? 'pill-ok' : r.status === 'failed' ? 'pill-warn' : '')}>{r.status}</span></td>
                  <td>{r.rows_published}</td>
                  <td>{r.rows_skipped}</td>
                </tr>
              ))}
              {runs.length === 0 && <tr><td className="px-4 py-8 text-center text-[#B8C5DB]" colSpan={5}>No runs yet. Upload a CSV/XLSX price list to get started.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  </div>;
}
