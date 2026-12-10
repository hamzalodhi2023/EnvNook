import { useAuth } from '@clerk/clerk-react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { createSupabaseClient } from '../lib/supabase';
import type { AppConfig } from '../lib/config';

const SupabaseContext = createContext<SupabaseClient | null>(null);

export function SupabaseProvider({ config, children }: { config: AppConfig; children: ReactNode }) {
  const { getToken, isSignedIn } = useAuth();

  const client = useMemo(
    () =>
      createSupabaseClient(config, async () => {
        if (!isSignedIn) return null;
        return getToken();
      }),
    [config, getToken, isSignedIn],
  );

  return <SupabaseContext.Provider value={client}>{children}</SupabaseContext.Provider>;
}

export function useSupabase(): SupabaseClient {
  const client = useContext(SupabaseContext);
  if (!client) throw new Error('useSupabase must be used inside SupabaseProvider');
  return client;
}
