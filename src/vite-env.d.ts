/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Supabase project URL. Public by design; guest mode is used when absent. */
  readonly VITE_SUPABASE_URL?: string;
  /** Supabase anon/publishable key. Never put a service-role key in a VITE_ variable. */
  readonly VITE_SUPABASE_ANON_KEY?: string;
}

