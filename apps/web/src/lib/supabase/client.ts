'use client';

import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { webEnv } from '@/config/env';

let browserClient: SupabaseClient | null = null;

export function getSupabaseBrowserClient(): SupabaseClient | null {
  if (!webEnv.NEXT_PUBLIC_SUPABASE_URL || !webEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    return null;
  }

  if (!browserClient) {
    browserClient = createBrowserClient(
      webEnv.NEXT_PUBLIC_SUPABASE_URL,
      webEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    );
  }

  return browserClient;
}
