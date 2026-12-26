import { createBrowserClient } from '@supabase/ssr';

function isConfigured(value: string | undefined) {
  if (!value) return false;
  const v = value.trim();
  if (!v) return false;
  // Ignore template placeholders so local/FastAPI auth fallback keeps working.
  if (/CHANGE_ME|YOUR_|REPLACE_ME/i.test(v)) return false;
  return true;
}

export function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!isConfigured(url) || !isConfigured(key)) return null;
  return createBrowserClient(url!, key!);
}

export const supabaseConfigured = () => {
  return isConfigured(process.env.NEXT_PUBLIC_SUPABASE_URL) && isConfigured(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
};
