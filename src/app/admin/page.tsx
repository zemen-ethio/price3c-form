"use client";
import { useState } from 'react';
import { api } from '@/lib/api';
export default function AdminPage(){
  const [email,setEmail]=useState('admin@localhost.test'); const [password,setPassword]=useState('Admin123!ChangeMe');
  const [msg,setMsg]=useState(''); const [merchants,setMerchants]=useState<any[]>([]); const [anoms,setAnoms]=useState<any[]>([]);
  async function login(){ try{ await api('/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password})}); setMsg('Logged in'); await load(); }catch(e:any){setMsg(e.message);} }
  async function load(){ try{ setMerchants(await api('/admin/merchants')); setAnoms(await api('/admin/anomalies')); }catch(e:any){setMsg(e.message);} }
  async function approve(id:string){ await api(`/admin/merchants/${id}/approve`,{method:'POST'}); await load(); }
  async function reject(id:string){ await api(`/admin/merchants/${id}/reject`,{method:'POST'}); await load(); }
  return <div className="space-y-4">
    <h1 className="text-2xl font-bold">Admin</h1>
    <p className="text-sm text-slate-600">Bootstrap admin from env. Approve merchants, review anomalies. (2FA setup endpoint available in API.)</p>
    <div className="flex gap-2"><input className="border rounded px-3 py-2" value={email} onChange={e=>setEmail(e.target.value)} /><input className="border rounded px-3 py-2" type="password" value={password} onChange={e=>setPassword(e.target.value)} /><button onClick={login} className="bg-emerald-600 text-white px-3 py-2 rounded">Login</button><button onClick={load} className="bg-slate-700 text-white px-3 py-2 rounded">Refresh</button></div>
    {msg && <div className="text-sm">{msg}</div>}
    <h2 className="font-semibold">Merchants</h2>
    <div className="bg-white border rounded overflow-auto"><table className="min-w-full text-sm"><thead className="bg-slate-100"><tr><th className="p-2">Name</th><th className="p-2">Email</th><th className="p-2">Status</th><th className="p-2">Action</th></tr></thead><tbody>
      {merchants.map(m=><tr key={m.id} className="border-t"><td className="p-2">{m.name}</td><td className="p-2">{m.contact_email}</td><td className="p-2">{m.status}</td><td className="p-2 flex gap-2"><button onClick={()=>approve(m.id)} className="text-emerald-700 underline">Approve</button><button onClick={()=>reject(m.id)} className="text-red-700 underline">Reject</button></td></tr>)}
      {merchants.length===0 && <tr><td className="p-3 text-slate-500" colSpan={4}>No merchants yet.</td></tr>}
    </tbody></table></div>
    <h2 className="font-semibold">Price anomalies (&gt;50% moves)</h2>
    <pre className="bg-slate-100 border rounded p-2 text-xs overflow-auto">{JSON.stringify(anoms,null,2)}</pre>
  </div>;
}
