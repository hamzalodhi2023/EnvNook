import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AppConfig } from './config';

/**
 * Creates a Supabase client that asks Clerk for a fresh token on every request.
 * A token captured once at sign-in would expire and cause 401s.
 */
export function createSupabaseClient(
  config: AppConfig,
  getToken: () => Promise<string | null>,
): SupabaseClient {
  return createClient(config.supabaseUrl, config.supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { 'X-Client-Info': 'envnook-web' } },
    accessToken: async () => (await getToken()) ?? null,
  });
}
