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
  if (!config.clerkPublishableKey) missing.push('VITE_CLERK_PUBLISHABLE_KEY');
  if (!config.supabaseUrl) missing.push('VITE_SUPABASE_URL');
  if (!config.supabaseAnonKey) missing.push('VITE_SUPABASE_ANON_KEY');

  return { config, missing };
}

export const isConfigured = (config: AppConfig): boolean =>
  Boolean(config.clerkPublishableKey && config.supabaseUrl && config.supabaseAnonKey);
