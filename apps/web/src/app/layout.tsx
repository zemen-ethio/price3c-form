import './globals.css';
import Link from 'next/link';
import { Plus_Jakarta_Sans } from 'next/font/google';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-plus-jakarta',
});

export const metadata = {
  title: 'form.price3c.com | Merchant Portal',
  description: 'Sign in to publish live merchant price updates for price3c.com.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={plusJakarta.variable}>
      <body className={plusJakarta.className}>
        <div className="status-banner">
          <strong>Pilot preview / sandbox.</strong> Prices are VAT-inclusive where provided. No real retailer partnerships claimed.
        </div>
        <header className="sticky top-0 z-40 border-b border-[rgba(90,112,158,0.30)] bg-[rgba(6,24,68,0.55)] backdrop-blur-[18px] backdrop-saturate-150">
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <Link href="/" className="flex items-center gap-3">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[rgba(255,255,255,0.35)] bg-[rgba(255,255,255,0.10)] text-sm font-bold text-white shadow-[0_8px_24px_rgba(0,0,0,0.2)]">P3</span>
              <span className="leading-tight">
                <span className="block text-[18px] font-bold tracking-[-0.01em] text-white">form.price3c.com</span>
                <span className="block text-[12px] font-medium text-[#B8C5DB]">Merchant &amp; Admin Portal</span>
              </span>
            </Link>
            <nav className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[14px] font-semibold text-[#D7E2F5]">
              <Link href="/" className="transition-colors hover:text-white">Search</Link>
              <Link href="/basket" className="transition-colors hover:text-white">Smart Basket</Link>
              <Link href="/login?role=merchant&next=/merchant" className="transition-colors hover:text-white">Merchant Sign in</Link>
              <Link href="/login?role=admin&next=/admin" className="transition-colors hover:text-white">Admin Sign in</Link>
            </nav>
          </div>
        </header>
        <main className="page-wrap">{children}</main>
        <footer className="mx-auto w-full max-w-6xl px-5 pb-10 pt-2 sm:px-6">
          <div className="glass-panel px-5 py-4 text-[13px] leading-[1.6] text-[#B8C5DB] sm:px-6">
            <span className="font-semibold text-white">Resonwave Technology</span> &middot; Secure merchant ingestion portal &middot; Publishes live prices to <span className="font-semibold text-white">price3c.com</span>.
          </div>
        </footer>
      </body>
    </html>
  );
}
