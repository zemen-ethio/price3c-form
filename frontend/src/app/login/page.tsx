"use client";
import { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { createClient, supabaseConfigured } from '@/lib/supabase/client';

type Role = 'merchant' | 'admin';

declare global {
  interface Window {
    turnstile?: {
      render: (container: string | HTMLElement, options: Record<string, unknown>) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
    };
  }
}

const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || '0x4AAAAAAHC_TJeyJEAMa9jX';

function LoginInner() {
  const router = useRouter();
  const sp = useSearchParams();
  const next = sp.get('next') || '';
  const initialRole = (sp.get('role') === 'admin' ? 'admin' : 'merchant') as Role;

  const [role, setRole] = useState<Role>(initialRole);
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState(initialRole === 'admin' ? '' : '');
  const [password, setPassword] = useState('');
  const [merchantName, setMerchantName] = useState('');
  const [msg, setMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileReady, setTurnstileReady] = useState(false);
  const turnstileRef = useRef<HTMLDivElement | null>(null);
  const turnstileWidgetId = useRef<string | null>(null);

  const useSupabase = supabaseConfigured();
  const supabase = createClient();

  useEffect(() => {
    if (window.turnstile) { setTurnstileReady(true); return; }
    const existing = document.querySelector('script[data-turnstile-script="1"]') as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener('load', () => setTurnstileReady(true), { once: true });
      return;
    }
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.defer = true;
    s.dataset.turnstileScript = '1';
    s.onload = () => setTurnstileReady(true);
    document.head.appendChild(s);
  }, []);

  useEffect(() => {
    if (checking || !turnstileReady || !turnstileRef.current || !window.turnstile) return;
    if (turnstileWidgetId.current) {
      try { window.turnstile.remove(turnstileWidgetId.current); } catch {}
      turnstileWidgetId.current = null;
    }
    setTurnstileToken('');
    turnstileWidgetId.current = window.turnstile.render(turnstileRef.current, {
      sitekey: TURNSTILE_SITE_KEY,
      action: mode === 'signup' ? 'signup' : 'login',
      theme: 'dark',
      callback: (token: string) => setTurnstileToken(token),
      'expired-callback': () => setTurnstileToken(''),
      'error-callback': () => setTurnstileToken(''),
    });
    return () => {
      if (turnstileWidgetId.current && window.turnstile) {
        try { window.turnstile.remove(turnstileWidgetId.current); } catch {}
        turnstileWidgetId.current = null;
      }
    };
  }, [checking, turnstileReady, mode, role]);

  function resetTurnstile() {
    setTurnstileToken('');
    if (turnstileWidgetId.current && window.turnstile) {
      try { window.turnstile.reset(turnstileWidgetId.current); } catch {}
    }
  }

  useEffect(() => {
    const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : '';
    const requestedRole = (sp.get('role') === 'admin' ? 'admin' : 'merchant') as Role;
    const destForRole = (r: string) => {
      const roleDest = r === 'admin' ? '/admin' : '/merchant';
      // Only honor next when it stays within the signed-in role's area.
      if (safeNext.startsWith(roleDest)) return safeNext;
      return roleDest;
    };

    (async () => {
      try {
        if (useSupabase && supabase) {
          const { data: { user } } = await supabase.auth.getUser();
          if (user) {
            const r = (user.app_metadata?.role || user.user_metadata?.role || 'merchant').toString();
            if (r === requestedRole) { router.replace(destForRole(r)); return; }
            // Logged in as a different role: let them sign in with the requested role.
            setChecking(false);
            return;
          }
        } else {
          const me = await api('/auth/me');
          if (me?.role === 'merchant' || me?.role === 'admin') {
            if (me.role === requestedRole) { router.replace(destForRole(me.role)); return; }
            // Logged in as a different role: let them sign in with the requested role.
            setChecking(false);
            return;
          }
        }
      } catch {}
      setChecking(false);
    })();
  }, [router, next, useSupabase, supabase, sp]);

  useEffect(() => {
    const r = (sp.get('role') === 'admin' ? 'admin' : 'merchant') as Role;
    setRole(r);
  }, [sp]);

  useEffect(() => { setMsg(''); setMode('signin'); setPassword(''); }, [role]);

  async function onSignIn(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true); setMsg('');
    const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : '';
    const destForRole = (r: string) => {
      const roleDest = r === 'admin' ? '/admin' : '/merchant';
      if (safeNext.startsWith(roleDest)) return safeNext;
      return roleDest;
    };
    try {
      if (!turnstileToken) throw new Error('Please complete the security check.');
      if (useSupabase && supabase) {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        const user = data.user;
        const r = (user?.app_metadata?.role || user?.user_metadata?.role || role).toString();
        if (role === 'admin' && r !== 'admin') { setMsg('This account is not an admin. Ask an admin to set your role=admin in Supabase profiles.'); resetTurnstile(); setLoading(false); return; }
        if (role === 'merchant' && r === 'admin') { setMsg('This account is an admin account. Use Admin sign in.'); resetTurnstile(); setLoading(false); return; }
        router.replace(destForRole(r));
        router.refresh();
        return;
      }
      // fallback: existing FastAPI auth
      const r = await api('/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, turnstile_token: turnstileToken }) });
      if (role === 'admin' && r.role !== 'admin') { setMsg('This account is not an admin account. Use Merchant sign in.'); resetTurnstile(); setLoading(false); return; }
      if (role === 'merchant' && r.role !== 'merchant') { setMsg('This account is an admin account. Use Admin sign in.'); resetTurnstile(); setLoading(false); return; }
      router.replace(destForRole(r.role));
    } catch (err: any) { setMsg(err.message || 'Sign in failed'); resetTurnstile(); }
    setLoading(false);
  }

  async function onSignup(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true); setMsg('');
    try {
      if (!turnstileToken) throw new Error('Please complete the security check.');
      if (useSupabase && supabase) {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { role: 'merchant', merchant_name: merchantName },
            emailRedirectTo: typeof window !== 'undefined' ? `${window.location.origin}/login?role=merchant&next=/merchant` : undefined,
          },
        });
        if (error) throw error;
        if (data.session) {
          await supabase.from('profiles').upsert({ id: data.user?.id, email, role: 'merchant', merchant_name: merchantName }, { onConflict: 'id' });
          router.replace('/merchant');
          router.refresh();
          return;
        }
        setMsg('Account created. Check your email to confirm, then sign in. An admin must approve your merchant account before publishing.');
        setMode('signin');
        resetTurnstile();
        setLoading(false);
        return;
      }
      // fallback: existing FastAPI auth
      const r = await api('/auth/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, merchant_name: merchantName, turnstile_token: turnstileToken }) });
      setMsg(`Account created (status: ${r.status || 'pending'}). You can sign in after admin approval.`);
      setMode('signin');
      resetTurnstile();
    } catch (err: any) { setMsg(err.message || 'Sign up failed'); resetTurnstile(); }
    setLoading(false);
  }

  async function signInWithProvider(provider: 'google' | 'github') {
    setLoading(true); setMsg('');
    try {
      if (!useSupabase || !supabase) { setMsg('Supabase Auth is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.'); setLoading(false); return; }
      const redirectTo = typeof window !== 'undefined' ? `${window.location.origin}/login?role=${role}&next=${encodeURIComponent(next || (role === 'admin' ? '/admin' : '/merchant'))}` : undefined;
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo,
          queryParams: provider === 'google' ? { prompt: 'select_account' } : undefined,
        },
      });
      if (error) throw error;
      // browser will redirect
    } catch (err: any) { setMsg(err.message || `Failed to sign in with ${provider}`); setLoading(false); }
  }

  return (
    <div className="space-y-8">
      <section className="space-y-3 pt-2">
        <p className="text-center text-[13px] font-semibold uppercase tracking-[0.18em] text-[#B8C5DB]">Secure access</p>
        <h1 className="section-title text-[32px] sm:text-[40px]">Sign in to form.price3c.com</h1>
        <p className="section-subtitle">Choose your portal to continue. Merchants manage branches and publish prices. Admins approve merchants and review anomalies.</p>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <button type="button" onClick={() => setRole('merchant')} className={"glass-card p-5 text-left transition-all " + (role === 'merchant' ? 'ring-2 ring-white/70 bg-[rgba(255,255,255,0.08)]' : 'hover:bg-[rgba(255,255,255,0.06)]')}>
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="text-[20px] font-semibold text-white">Merchant Portal</div>
              <p className="mt-2 text-[14px] leading-[1.5] text-[#B8C5DB]">Upload POS/barcode price lists, manage store branches, and publish live updates to price3c.com.</p>
            </div>
            <span className={"radio-indicator mt-1 " + (role === 'merchant' ? 'bg-[rgba(255,255,255,0.22)] shadow-[inset_0_0_0_4px_rgba(6,24,68,0.7)]' : '')} aria-hidden="true" />
          </div>
        </button>
        <button type="button" onClick={() => setRole('admin')} className={"glass-card p-5 text-left transition-all " + (role === 'admin' ? 'ring-2 ring-white/70 bg-[rgba(255,255,255,0.08)]' : 'hover:bg-[rgba(255,255,255,0.06)]')}>
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="text-[20px] font-semibold text-white">Admin Console</div>
              <p className="mt-2 text-[14px] leading-[1.5] text-[#B8C5DB]">Approve merchant accounts, monitor ingestion, and review price anomalies.</p>
            </div>
            <span className={"radio-indicator mt-1 " + (role === 'admin' ? 'bg-[rgba(255,255,255,0.22)] shadow-[inset_0_0_0_4px_rgba(6,24,68,0.7)]' : '')} aria-hidden="true" />
          </div>
        </button>
      </section>

      <section className="glass-card p-5 sm:p-6 max-w-2xl mx-auto w-full">
        <div className="flex items-center justify-between gap-4 flex-wrap mb-5">
          <div>
            <h2 className="text-[24px] font-bold text-white">{role === 'admin' ? 'Admin sign in' : (mode === 'signup' ? 'Create merchant account' : 'Merchant sign in')}</h2>
            <p className="text-[14px] text-[#B8C5DB] mt-1">{role === 'admin' ? 'Use your admin credentials.' : (mode === 'signup' ? 'After sign up, an admin must approve your account before publishing.' : 'Sign in to access your merchant dashboard.')}</p>
          </div>
          {role === 'merchant' && (
            <button type="button" className="btn-secondary" onClick={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setMsg(''); }}>
              {mode === 'signin' ? 'Create account' : 'Back to sign in'}
            </button>
          )}
        </div>

        {checking ? (
          <div className="text-[14px] text-[#B8C5DB]">Checking session...</div>
        ) : mode === 'signup' && role === 'merchant' ? (
          <form onSubmit={onSignup} className="space-y-4">
            <div>
              <label className="label-text mb-2 block">Merchant / store name</label>
              <input className="field-input" value={merchantName} onChange={e => setMerchantName(e.target.value)} placeholder="e.g. Lulu Hypermarket" required />
            </div>
            <div>
              <label className="label-text mb-2 block">Work email</label>
              <input className="field-input" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="name@company.com" required />
            </div>
            <div>
              <label className="label-text mb-2 block">Password</label>
              <input className="field-input" type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Minimum 10 characters" required />
            </div>
            <div className="pt-1"><div ref={turnstileRef} /></div>
            {msg && <div className="msg-block">{msg}</div>}
            <button type="submit" disabled={loading} className="btn-primary w-full">{loading ? 'Please wait...' : 'Create merchant account'}</button>
          </form>
        ) : (
          <div className="space-y-4">
            <form onSubmit={onSignIn} className="space-y-4">
              <div>
                <label className="label-text mb-2 block">Email</label>
                <input className="field-input" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder={role === 'admin' ? 'admin@price3c.com' : 'name@company.com'} required />
              </div>
              <div>
                <label className="label-text mb-2 block">Password</label>
                <input className="field-input" type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Enter password" required />
              </div>
              <div className="pt-1"><div ref={turnstileRef} /></div>
              {msg && <div className="msg-block">{msg}</div>}
              <button type="submit" disabled={loading} className="btn-primary w-full">{loading ? 'Signing in...' : `Sign in with Email`}</button>
            </form>

            <div className="flex items-center gap-3 py-1">
              <div className="h-px flex-1 bg-[rgba(184,197,219,0.25)]" />
              <span className="text-[12px] font-medium text-[#B8C5DB]">or continue with</span>
              <div className="h-px flex-1 bg-[rgba(184,197,219,0.25)]" />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <button type="button" disabled={loading} onClick={() => signInWithProvider('google')} className="btn-secondary w-full">
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#EA4335" d="M12 10.2v3.9h5.4c-.2 1.2-.9 2.2-1.9 2.9l3.1 2.4c1.8-1.7 2.8-4.1 2.8-7 0-.7-.1-1.4-.2-2H12z"/><path fill="#34A853" d="M12 22c2.7 0 5-0.9 6.6-2.5l-3.1-2.4c-.9.6-2 .9-3.5.9-2.7 0-5-1.8-5.8-4.2H3v2.5C4.7 19.8 8.1 22 12 22z"/><path fill="#4A90E2" d="M6.2 13.8A6 6 0 0 1 5.9 12c0-.6.1-1.2.3-1.8V7.7H3A10 10 0 0 0 2 12c0 1.6.4 3.1 1 4.3l3.2-2.5z"/><path fill="#FBBC05" d="M12 5.9c1.5 0 2.8.5 3.8 1.5l2.9-2.9C17 2.9 14.7 2 12 2 8.1 2 4.7 4.2 3 7.7l3.2 2.5c.8-2.4 3.1-4.3 5.8-4.3z"/></svg>
                Google
              </button>
              <button type="button" disabled={loading} onClick={() => signInWithProvider('github')} className="btn-secondary w-full">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2.2c-3.3.7-4-1.4-4-1.4-.5-1.4-1.3-1.8-1.3-1.8-1.1-.8.1-.8.1-.8 1.2.1 1.9 1.2 1.9 1.2 1.1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-5.9 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.3 1.2a11.4 11.4 0 0 1 6 0C17.7 6.2 18.7 6.5 18.7 6.5c.7 1.6.2 2.8.1 3.1.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.2c0 .3.2.7.8.6A12 12 0 0 0 12 .5z"/></svg>
                GitHub
              </button>
            </div>
          </div>
        )}

        <div className="mt-5 space-y-2">
          <p className="text-[13px] text-[#B8C5DB] leading-[1.6]">By continuing, you agree to use this portal for authorized price updates only.</p>
          <p className="text-[12px] text-[#93A7C8]">{useSupabase ? 'Authentication: Supabase (secure session).' : 'Authentication: local API session (set Supabase env vars to enable Supabase Auth).'}</p>
        </div>
      </section>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="glass-card p-8 text-center text-[#B8C5DB]">Loading...</div>}>
      <LoginInner />
    </Suspense>
  );
}
