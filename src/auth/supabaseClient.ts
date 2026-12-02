import type { AuthClientLike } from './types';

export interface AuthConfig {
  url: string | null;
  anonKey: string | null;
  /** True when both URL and anon key are present. */
  configured: boolean;
}

export function getAuthConfig(env: Partial<ImportMetaEnv> = import.meta.env): AuthConfig {
  const url = env.VITE_SUPABASE_URL?.trim() || null;
  const anonKey = env.VITE_SUPABASE_ANON_KEY?.trim() || null;
  return { url, anonKey, configured: url !== null && anonKey !== null };
}

/** The real client, with the library loaded lazily so guest bundles stay small. Null when unconfigured. */
export async function loadSupabaseClient(
  config: AuthConfig = getAuthConfig(),
): Promise<SupabaseClientLike | null> {
  if (!config.configured || !config.url || !config.anonKey) return null;
  const { createClient } = await import('@supabase/supabase-js');
  return createClient(config.url, config.anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
  }) as unknown as SupabaseClientLike;
}

// The data layer builds typed queries on top of this; the table builder is loosely typed on purpose.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type SupabaseClientLike = AuthClientLike & { from: (table: string) => any };


