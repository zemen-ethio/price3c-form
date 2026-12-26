import './globals.css';
import Link from 'next/link';

export const metadata = { title: 'UAE PriceCompare (Sandbox)', description: 'Compare retail prices across UAE Emirates' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="bg-amber-100 text-amber-900 text-xs px-4 py-2 text-center">Pilot preview / sandbox demo data. Prices are VAT-inclusive where provided. No real retailer partnerships claimed.</div>
        <header className="bg-white border-b">
          <div className="max-w-6xl mx-auto px-4 py-3 flex gap-4 items-center justify-between">
            <Link href="/" className="font-bold text-lg text-emerald-700">UAE PriceCompare</Link>
            <nav className="flex gap-4 text-sm">
              <Link href="/">Search</Link>
              <Link href="/basket">Smart Basket</Link>
              <Link href="/merchant">Merchant Portal</Link>
              <Link href="/admin">Admin</Link>
            </nav>
          </div>
        </header>
        <main className="max-w-6xl mx-auto px-4 py-6">{children}</main>
        <footer className="max-w-6xl mx-auto px-4 py-8 text-xs text-slate-500">Resonwave Technology · Sandbox localhost build · Shows “Last verified” per offer; stale after 48h.</footer>
      </body>
    </html>
  );
}
