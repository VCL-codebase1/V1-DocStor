import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { webEnv } from '@/config/env';

export async function createSupabaseServerClient() {
  if (!webEnv.NEXT_PUBLIC_SUPABASE_URL || !webEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    return null;
  }

  const cookieStore = await cookies();

  return createServerClient(
    webEnv.NEXT_PUBLIC_SUPABASE_URL,
    webEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options);
            });
          } catch {
            // Ignored inside Server Components when cookies are read-only; proxy handles refresh.
          }
        },
      },
    },
  );
}
