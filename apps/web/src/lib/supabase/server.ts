import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

function isConfigured(value: string | undefined) {
  if (!value) return false;
  const v = value.trim();
  if (!v) return false;
  if (/CHANGE_ME|YOUR_|REPLACE_ME/i.test(v)) return false;
  return true;
}

export function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!isConfigured(url) || !isConfigured(key)) return null;
  const cookieStore = cookies();
  return createServerClient(url!, key!, {
    cookies: {
      getAll() { return cookieStore.getAll(); },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Server Component context - middleware handles refresh.
        }
      },
    },
  });
}
