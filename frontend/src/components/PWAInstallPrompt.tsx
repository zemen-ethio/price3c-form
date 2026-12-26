'use client';
import { useEffect, useState } from 'react';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
};

const DISMISS_KEY = 'p3c-form-install-dismissed-at';
const REPROMPT_MS = 60 * 60 * 1000; // 1 hour

export default function PWAInstallPrompt() {
  const [visible, setVisible] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showReopen, setShowReopen] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)').matches || (window.navigator as any).standalone === true;
    setIsStandalone(standalone);
    if (standalone) return;
    const ua = window.navigator.userAgent.toLowerCase();
    const ios = /iphone|ipad|ipod/.test(ua);
    setIsIOS(ios);

    const dismissedAt = Number(window.localStorage.getItem(DISMISS_KEY) || 0);
    const recentlyDismissed = dismissedAt && Date.now() - dismissedAt < REPROMPT_MS;
    if (recentlyDismissed) {
      setShowReopen(true);
      const t = window.setTimeout(() => { setVisible(true); setShowReopen(false); }, REPROMPT_MS - (Date.now() - dismissedAt));
      return () => window.clearTimeout(t);
    }

    const onBeforeInstallPrompt = (event: Event) => { event.preventDefault(); setDeferredPrompt(event as BeforeInstallPromptEvent); setVisible(true); };
    const onAppInstalled = () => { setVisible(false); setShowReopen(false); setDeferredPrompt(null); window.localStorage.setItem(DISMISS_KEY, String(Date.now())); };
    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
    const timer = window.setTimeout(() => setVisible(true), ios ? 1200 : 3000);
    return () => { window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt); window.removeEventListener('appinstalled', onAppInstalled); window.clearTimeout(timer); };
  }, []);

  const close = (reopen: boolean) => {
    setVisible(false);
    setShowReopen(reopen);
    window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
    window.setTimeout(() => { setVisible(true); setShowReopen(false); }, REPROMPT_MS);
  };

  const install = async () => {
    if (!deferredPrompt) { close(true); return; }
    try { await deferredPrompt.prompt(); const { outcome } = await deferredPrompt.userChoice; close(outcome !== 'accepted'); }
    catch { close(true); }
    finally { setDeferredPrompt(null); }
  };

  if (isStandalone) return null;

  return (
    <>
      {visible && (
        <div className="fixed inset-x-0 bottom-4 z-[80] flex justify-center px-4 sm:bottom-6" role="dialog" aria-label="Install 3C app">
          <div className="w-full max-w-md rounded-[16px] border border-[rgba(255,255,255,0.25)] bg-[rgba(16,42,94,0.92)] p-5 shadow-[0_20px_50px_rgba(0,0,0,0.4)] backdrop-blur-[20px]">
            <div className="flex items-start gap-3">
              <img src="/icon-192.png" alt="3C" width={48} height={48} className="h-12 w-12 shrink-0 rounded-xl border border-[rgba(255,255,255,0.2)]" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-[17px] font-bold text-white">3C</h2>
                  <span className="rounded-full border border-[rgba(255,255,255,0.25)] bg-[rgba(255,255,255,0.08)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#D7E2F5]">Install</span>
                </div>
                <p className="mt-1 text-[13px] leading-[1.6] text-[#B8C5DB]">Install the price3c merchant portal for a faster app-like experience on desktop and phone.</p>
              </div>
              <button type="button" onClick={() => close(true)} aria-label="Close" className="rounded-full p-1 text-[#B8C5DB] hover:bg-white/10 hover:text-white">
                <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" /></svg>
              </button>
            </div>
            {isIOS && (
              <div className="mt-4 rounded-xl border border-[rgba(255,255,255,0.15)] bg-[rgba(255,255,255,0.06)] p-3 text-[12px] text-[#D7E2F5]">
                <p className="font-semibold text-white">On iPhone / iPad:</p>
                <ol className="mt-1 list-decimal space-y-1 pl-4"><li>Tap Share.</li><li>Choose "Add to Home Screen".</li><li>Tap "Add".</li></ol>
              </div>
            )}
            <div className="mt-4 flex gap-2">
              {!isIOS && <button type="button" onClick={install} className="btn-primary flex-1 !py-2.5 !text-[14px]">Install 3C</button>}
              <button type="button" onClick={() => close(true)} className={`${isIOS ? 'w-full' : 'flex-1'} btn-secondary !py-2.5 !text-[14px]`}>{isIOS ? 'Got it' : 'Not now'}</button>
            </div>
          </div>
        </div>
      )}
      {showReopen && !visible && (
        <button type="button" onClick={() => setVisible(true)} className="fixed bottom-4 right-4 z-[70] flex items-center gap-2 rounded-full border border-[rgba(255,255,255,0.3)] bg-[rgba(16,42,94,0.9)] px-4 py-2 text-[13px] font-semibold text-white shadow-[0_10px_24px_rgba(0,0,0,0.3)] backdrop-blur-[14px] hover:bg-[rgba(28,63,131,0.95)]">
          <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fillRule="evenodd" d="M10 3a1 1 0 011 1v7.586l2.293-2.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L9 11.586V4a1 1 0 011-1zM4 15a1 1 0 011-1h10a1 1 0 110 2H5a1 1 0 01-1-1z" clipRule="evenodd" /></svg>
          Install 3C
        </button>
      )}
    </>
  );
}
