export interface AppConfig {
  clerkPublishableKey: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
}

function read(name: string): string {
  const value = import.meta.env[name as keyof ImportMetaEnv] as string | undefined;
  return (value ?? '').trim();
}

export function loadConfig(): { config: AppConfig; missing: string[] } {
  const config: AppConfig = {
    clerkPublishableKey: read('VITE_CLERK_PUBLISHABLE_KEY'),
    supabaseUrl: read('VITE_SUPABASE_URL'),
    supabaseAnonKey: read('VITE_SUPABASE_ANON_KEY'),
  };

  const missing: string[] = [];
  if (!isClerkKey(config.clerkPublishableKey)) missing.push('VITE_CLERK_PUBLISHABLE_KEY');
  if (!isSupabaseUrl(config.supabaseUrl)) missing.push('VITE_SUPABASE_URL');
  if (!isSupabaseKey(config.supabaseAnonKey)) missing.push('VITE_SUPABASE_ANON_KEY');

  return { config, missing };
}

/**
 * Rejects placeholder values. A wrong key would throw inside ClerkProvider and
 * leave a blank page, so we check the shape before rendering it.
 */
function isClerkKey(value: string): boolean {
  return /^pk_(test|live)_[A-Za-z0-9]{20,}$/.test(value) && !value.includes('your_');
}

function isSupabaseUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname.endsWith('.supabase.co') && !value.includes('your-project');
  } catch {
    return false;
  }
}

function isSupabaseKey(value: string): boolean {
  return value.length > 40 && !value.includes('your_');
}

export const isConfigured = (config: AppConfig): boolean =>
  isClerkKey(config.clerkPublishableKey) && isSupabaseUrl(config.supabaseUrl) && isSupabaseKey(config.supabaseAnonKey);
