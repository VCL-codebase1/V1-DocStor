import { sanitizeRedirectPath } from '@v1-docstor/contracts';
import { NextResponse, type NextRequest } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function GET(request: NextRequest): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get('code');
  const rawNext = searchParams.get('next');
  const safeNext = sanitizeRedirectPath(rawNext, '/dashboard');
  const origin = new URL(request.url).origin;

  if (!code) {
    const loginRedirect = NextResponse.redirect(`${origin}/login`);
    loginRedirect.headers.set('Cache-Control', 'private, no-store, max-age=0');
    return loginRedirect;
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    const unavailableRedirect = NextResponse.redirect(`${origin}/login`);
    unavailableRedirect.headers.set('Cache-Control', 'private, no-store, max-age=0');
    return unavailableRedirect;
  }

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    const errorRedirect = NextResponse.redirect(`${origin}/login`);
    errorRedirect.headers.set('Cache-Control', 'private, no-store, max-age=0');
    return errorRedirect;
  }

  const targetRedirect = NextResponse.redirect(`${origin}${safeNext}`);
  targetRedirect.headers.set('Cache-Control', 'private, no-store, max-age=0');
  return targetRedirect;
}
