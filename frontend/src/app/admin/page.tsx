"use client";
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { createClient as createSupabaseClient } from '@/lib/supabase/client';

export default function AdminPage() {
  const router = useRouter();
  const [authChecked, setAuthChecked] = useState(false);
  const [me, setMe] = useState<any>(null);
  const [msg, setMsg] = useState('');
  const [merchants, setMerchants] = useState<any[]>([]);
  const [anoms, setAnoms] = useState<any[]>([]);

  async function load() {
    try {
      setMerchants(await api('/admin/merchants'));
      setAnoms(await api('/admin/anomalies'));
    } catch (e: any) { setMsg(e.message); }
  }

  useEffect(() => {
    (async () => {
      try {
        const supabase = createSupabaseClient();
        if (supabase) {
          const { data: { user } } = await supabase.auth.getUser();
          if (user) {
            const role = (user.app_metadata?.role || user.user_metadata?.role || '').toString();
            if (role !== 'admin') { router.replace('/login?role=admin&next=/admin'); return; }
            setMe({ email: user.email, role: 'admin' });
            setAuthChecked(true);
            await load();
            return;
          }
        }
        const m = await api('/auth/me');
        if (m?.role !== 'admin') { router.replace('/login?role=admin&next=/admin'); return; }
        setMe(m);
        setAuthChecked(true);
        await load();
      } catch {
        router.replace('/login?role=admin&next=/admin');
      }
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function logout() {
    try { const supabase = createSupabaseClient(); if (supabase) await supabase.auth.signOut(); } catch {}
    try { await api('/auth/logout', { method: 'POST' }); } catch {}
    router.replace('/login?role=admin');
  }
  async function approve(id: string) { await api(`/admin/merchants/${id}/approve`, { method: 'POST' }); await load(); }
  async function reject(id: string) { await api(`/admin/merchants/${id}/reject`, { method: 'POST' }); await load(); }

  if (!authChecked) {
    return <div className="glass-card p-8 text-center text-[#B8C5DB]">Checking sign-in...</div>;
  }

  return <div className="space-y-8">
    <section className="space-y-3 pt-2">
      <p className="text-center text-[13px] font-semibold uppercase tracking-[0.18em] text-[#B8C5DB]">Operations</p>
      <h1 className="section-title text-[32px] sm:text-[40px]">Admin Console</h1>
      <p className="section-subtitle">Approve merchants, and review price anomalies. 2FA setup is available via the API.</p>
    </section>

    <section className="glass-card p-5 sm:p-6 space-y-4">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-[20px] font-semibold text-white">Signed in</h2>
          <p className="text-[14px] text-[#B8C5DB] mt-1"><span className="text-white font-semibold">{me?.email}</span> (admin)</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={load} className="btn-secondary">Refresh</button>
          <button onClick={logout} className="btn-secondary">Sign out</button>
        </div>
      </div>
      {msg && <div className="msg-block">{msg}</div>}
    </section>

    <section className="space-y-3">
      <div className="flex items-end justify-between gap-4 px-1">
        <div>
          <h2 className="text-[20px] font-semibold text-white">Merchants</h2>
          <p className="text-[14px] text-[#B8C5DB]">Approve trusted merchants before their prices go live.</p>
        </div>
        <span className="pill">{merchants.length} total</span>
      </div>
      <div className="glass-card overflow-hidden">
        <div className="overflow-auto">
          <table className="table-glass min-w-full">
            <thead><tr><th>Name</th><th>Email</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {merchants.map(m => (
                <tr key={m.id}>
                  <td className="font-medium text-white">{m.name}</td>
                  <td className="text-[#D7E2F5]">{m.contact_email}</td>
                  <td>
                    <span className={'pill ' + (m.status === 'approved' ? 'pill-ok' : m.status === 'rejected' ? 'pill-warn' : '')}>{m.status}</span>
                  </td>
                  <td>
                    <div className="flex flex-wrap gap-3">
                      <button onClick={() => approve(m.id)} className="text-link">Approve</button>
                      <button onClick={() => reject(m.id)} className="text-link text-[#FDE68A] [border-bottom-color:rgba(253,230,138,0.35)]">Reject</button>
                    </div>
                  </td>
                </tr>
              ))}
              {merchants.length === 0 && <tr><td className="px-4 py-8 text-center text-[#B8C5DB]" colSpan={4}>No merchants yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <section className="space-y-3">
      <div className="px-1">
        <h2 className="text-[20px] font-semibold text-white">Price anomalies (&gt;50% moves)</h2>
        <p className="text-[14px] text-[#B8C5DB]">Review unusually large price swings before they affect trust.</p>
      </div>
      <div className="glass-card p-4 sm:p-5">
        <pre className="msg-block max-h-[360px] text-[12px] leading-[1.6]">{JSON.stringify(anoms, null, 2)}</pre>
      </div>
    </section>
  </div>;
}
