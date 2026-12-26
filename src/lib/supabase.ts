import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const rawUrl = import.meta.env.VITE_SUPABASE_URL?.trim() ?? '';
const rawKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ||
  import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ||
  '';

export const SUPABASE_URL = rawUrl.replace(/\/+$/, '');
export const SUPABASE_KEY = rawKey;
export const SONGS_BUCKET =
  import.meta.env.VITE_SUPABASE_SONGS_BUCKET?.trim() || 'songs';

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

const showSampleEnv = import.meta.env.VITE_SHOW_SAMPLE_DATA?.trim().toLowerCase();
export const shouldShowSampleData =
  showSampleEnv === 'true'
    ? true
    : showSampleEnv === 'false'
      ? false
      : import.meta.env.DEV;

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null;

/**
 * Returns the active Supabase access token when a user is signed in,
 * falling back to the public client key if no session is present.
 * (Authenticated room-member policies still require a signed-in JWT.)
 */
export async function getSupabaseBearerToken(): Promise<string> {
  if (!supabase) return SUPABASE_KEY;
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token || SUPABASE_KEY;
  } catch {
    return SUPABASE_KEY;
  }
}
