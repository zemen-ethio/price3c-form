import './globals.css';
import Link from 'next/link';
import { Plus_Jakarta_Sans } from 'next/font/google';
import PWAInstallPrompt from '@/components/PWAInstallPrompt';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-plus-jakarta',
});

export const metadata = {
  metadataBase: new URL('https://form.price3c.com'),
  title: 'form.price3c.com | Merchant Portal',
  description: 'Sign in to publish live merchant price updates for price3c.com.',
  applicationName: 'price3c Merchant Portal',
  alternates: { canonical: '/' },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: '48x48' },
      { url: '/icon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
    shortcut: ['/favicon.ico'],
  },
  openGraph: {
    title: 'form.price3c.com | Merchant Portal',
    description: 'Sign in to publish live merchant price updates for price3c.com.',
    url: 'https://form.price3c.com',
    siteName: 'price3c Merchant Portal',
    type: 'website',
    images: [{ url: '/logo.png', width: 360, height: 180, alt: 'price3c logo' }],
  },
  robots: { index: true, follow: true },
  manifest: '/manifest.json',
  appleWebApp: { capable: true, statusBarStyle: 'default', title: '3C' },
};

export const viewport = {
  themeColor: '#183F8A',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={plusJakarta.variable}>
      <head>
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="application-name" content="3C" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
      </head>
      <body className={plusJakarta.className}>
        <div className="status-banner">
          <strong>Pilot preview / sandbox.</strong> Prices are VAT-inclusive where provided. No real retailer partnerships claimed.
        </div>
        <header className="sticky top-0 z-40 border-b border-[rgba(90,112,158,0.30)] bg-[rgba(6,24,68,0.55)] backdrop-blur-[18px] backdrop-saturate-150">
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <Link href="/" className="flex items-center gap-3" aria-label="price3c Merchant Portal home">
              <img
                src="/logo.webp"
                alt="price3c logo"
                width={120}
                height={60}
                className="h-11 w-auto rounded-md"
                loading="eager"
                decoding="async"
              />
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
        <PWAInstallPrompt />
        <script dangerouslySetInnerHTML={{ __html: `if('serviceWorker' in navigator){window.addEventListener('load',function(){navigator.serviceWorker.register('/sw.js').catch(function(){})})}` }} />
      </body>
    </html>
  );
}
