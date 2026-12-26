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
      { url: '/favicon.webp', type: 'image/webp' },
      { url: '/favicon.ico', sizes: '48x48' },
      { url: '/icon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
    shortcut: ['/favicon.webp'],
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
        <header className="sticky top-0 z-40 border-b border-[rgba(90,112,158,0.30)] bg-[rgba(6,24,68,0.55)] backdrop-blur-[18px] backdrop-saturate-150">
          <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-5 py-4 sm:px-6">
            <Link href="/" className="flex items-center shrink-0" aria-label="price3c home">
              <img src="/header-logo.webp" alt="price3c" className="h-10 w-auto sm:h-12" />
            </Link>
            <nav className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[15px] font-bold tracking-[0.01em] text-white sm:gap-x-8 sm:text-[18px]">
              <Link href="/" className="transition-colors hover:text-[#9FD6FF]">Search</Link>
              <Link href="/basket" className="transition-colors hover:text-[#9FD6FF]">Smart Basket</Link>
              <Link href="/login?role=merchant&next=/merchant" className="transition-colors hover:text-[#9FD6FF]">Merchant Login</Link>
              <Link href="/login?role=admin&next=/admin" className="transition-colors hover:text-[#9FD6FF]">Admin Login</Link>
            </nav>
            <div className="hidden w-[120px] shrink-0 lg:block" aria-hidden="true" />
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
