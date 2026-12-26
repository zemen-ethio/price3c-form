"use client";
import { useState } from 'react';
import { api } from '@/lib/api';

export default function MerchantPage() {
  const [email,setEmail]=useState('storea@localhost.test'); const [password,setPassword]=useState('Password123!');
  const [name,setName]=useState('Store A'); const [me,setMe]=useState<any>(null); const [msg,setMsg]=useState('');
  const [branches,setBranches]=useState<any[]>([]); const [branchName,setBranchName]=useState('Main Branch'); const [emirate,setEmirate]=useState('Sharjah');
  const [file,setFile]=useState<File|null>(null); const [vertical,setVertical]=useState('SUPERMARKET'); const [idType,setIdType]=useState('EAN_UPC');
  const [map,setMap]=useState('{"universal_id":"POS_BARCODE","item_name_en":"ITEM_DESC_EN","item_name_ar":"ITEM_DESC_AR","brand":"BRAND_NAME","regular_price_aed":"SELLING_PRICE_AED","promo_price_aed":"OFFER_PRICE"}');
  const [branchId,setBranchId]=useState(''); const [runs,setRuns]=useState<any[]>([]);

  async function signup(){ try{ setMsg(JSON.stringify(await api('/auth/signup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,merchant_name:name})}))); }catch(e:any){setMsg(e.message);} }
  async function login(){ try{ await api('/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password})}); const m=await api('/auth/me'); setMe(m); setMsg('Logged in'); await load(); }catch(e:any){setMsg(e.message);} }
  async function load(){ try{ const b=await api('/merchant/branches'); setBranches(b); if(b[0] && !branchId) setBranchId(b[0].id); setRuns(await api('/merchant/runs')); }catch(e:any){} }
  async function createBranch(){ try{ await api('/merchant/branches',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:branchName,emirate})}); await load(); }catch(e:any){setMsg(e.message);} }
  async function publish(){ if(!file||!branchId) return setMsg('Pick file and branch'); const fd=new FormData(); fd.append('branch_id',branchId); fd.append('vertical',vertical); fd.append('id_type',idType); fd.append('column_map_json',map); fd.append('confirm_full_upload','false'); fd.append('file',file); try{ setMsg('Publishing...'); const r=await api('/ingestion/publish',{method:'POST',body:fd}); setMsg(JSON.stringify(r)); await load(); }catch(e:any){setMsg(e.message);} }

  return <div className="space-y-4">
    <h1 className="text-2xl font-bold">Merchant Portal</h1>
    <p className="text-sm text-slate-600">Signup → admin approval → create branch → upload CSV/XLSX with column mapping. Raw files are not stored; only mapped columns are imported.</p>
    <div className="grid md:grid-cols-4 gap-2">
      <input className="border rounded px-3 py-2" value={name} onChange={e=>setName(e.target.value)} placeholder="Merchant name" />
      <input className="border rounded px-3 py-2" value={email} onChange={e=>setEmail(e.target.value)} placeholder="Email" />
      <input className="border rounded px-3 py-2" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Password" />
      <div className="flex gap-2"><button onClick={signup} className="bg-slate-800 text-white px-3 py-2 rounded">Sign up</button><button onClick={login} className="bg-emerald-600 text-white px-3 py-2 rounded">Login</button></div>
    </div>
    {me && <div className="text-sm bg-emerald-50 border border-emerald-200 p-2 rounded">Logged in as {me.email} ({me.role}) merchant status: {me.merchant?.status}</div>}
    <div className="grid md:grid-cols-4 gap-2">
      <input className="border rounded px-3 py-2" value={branchName} onChange={e=>setBranchName(e.target.value)} placeholder="Branch name" />
      <select className="border rounded px-3 py-2" value={emirate} onChange={e=>setEmirate(e.target.value)}>{['Dubai','Abu Dhabi','Sharjah','Ajman','Ras Al Khaimah','Fujairah','Umm Al Quwain'].map(v=><option key={v}>{v}</option>)}</select>
      <button onClick={createBranch} className="bg-slate-700 text-white rounded px-3 py-2">Create branch</button>
      <select className="border rounded px-3 py-2" value={branchId} onChange={e=>setBranchId(e.target.value)}><option value="">Select branch</option>{branches.map(b=><option key={b.id} value={b.id}>{b.name} ({b.emirate})</option>)}</select>
    </div>
    <div className="grid md:grid-cols-4 gap-2">
      <select className="border rounded px-3 py-2" value={vertical} onChange={e=>setVertical(e.target.value)}><option value="SUPERMARKET">Supermarket</option><option value="AUTO_PARTS">Auto parts</option><option value="KITCHEN_APPLIANCES">Kitchen & appliances</option></select>
      <select className="border rounded px-3 py-2" value={idType} onChange={e=>setIdType(e.target.value)}><option value="EAN_UPC">EAN/UPC</option><option value="OEM_PART_NO">OEM Part No</option><option value="BRAND_MODEL_SKU">Brand Model SKU</option></select>
      <input className="border rounded px-3 py-2" type="file" accept=".csv,.xlsx,.xls" onChange={e=>setFile(e.target.files?.[0]||null)} />
      <button onClick={publish} className="bg-emerald-600 text-white rounded px-3 py-2">Publish prices</button>
    </div>
    <textarea className="w-full border rounded p-2 font-mono text-xs h-28" value={map} onChange={e=>setMap(e.target.value)} />
    <div className="text-xs text-slate-600">Column map JSON keys: universal_id,item_name_en,item_name_ar,brand,regular_price_aed,promo_price_aed</div>
    {msg && <pre className="bg-slate-100 border rounded p-2 text-xs overflow-auto">{msg}</pre>}
    <h2 className="font-semibold">Recent ingestion runs</h2>
    <div className="bg-white border rounded overflow-auto"><table className="min-w-full text-sm"><thead className="bg-slate-100"><tr><th className="p-2">Time</th><th className="p-2">File</th><th className="p-2">Status</th><th className="p-2">Published</th><th className="p-2">Skipped</th></tr></thead><tbody>{runs.map(r=><tr key={r.id} className="border-t"><td className="p-2">{new Date(r.created_at).toLocaleString()}</td><td className="p-2">{r.filename}</td><td className="p-2">{r.status}</td><td className="p-2">{r.rows_published}</td><td className="p-2">{r.rows_skipped}</td></tr>)}{runs.length===0 && <tr><td className="p-3 text-slate-500" colSpan={5}>No runs yet.</td></tr>}</tbody></table></div>
  </div>;
}
