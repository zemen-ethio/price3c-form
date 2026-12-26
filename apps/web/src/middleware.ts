import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';

const PROTECTED = ['/merchant', '/admin'];

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const path = request.nextUrl.pathname;
  const isProtected = PROTECTED.some((p) => path === p || path.startsWith(p + '/'));

  // If Supabase isn't configured, allow (legacy API auth still applies inside pages/API).
  if (!url || !key) return response;

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() { return request.cookies.getAll(); },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const { data: { user } } = await supabase.auth.getUser();

  if (isProtected && !user) {
    const login = new URL('/login', request.url);
    login.searchParams.set('next', path);
    login.searchParams.set('role', path.startsWith('/admin') ? 'admin' : 'merchant');
    return NextResponse.redirect(login);
  }

  // Role gate using user metadata (role: 'admin' | 'merchant')
  if (user && path.startsWith('/admin')) {
    const role = (user.app_metadata?.role || user.user_metadata?.role || '').toString();
    if (role && role !== 'admin') {
      const login = new URL('/login', request.url);
      login.searchParams.set('error', 'admin_required');
      return NextResponse.redirect(login);
    }
  }
  if (user && path.startsWith('/merchant')) {
    const role = (user.app_metadata?.role || user.user_metadata?.role || '').toString();
    if (role && role === 'admin') {
      // admins may access merchant too; no block
    }
  }

  return response;
}

export const config = {
  matcher: ['/merchant/:path*', '/admin/:path*', '/login'],
};
