import type { EmailOtpType } from '@supabase/supabase-js';
import { sanitizeRedirectPath } from '@v1-docstor/contracts';
import { NextResponse, type NextRequest } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const VALID_OTP_TYPES = new Set<string>(['invite', 'signup', 'recovery', 'magiclink', 'email']);

export async function GET(request: NextRequest): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get('code');
  const tokenHash = searchParams.get('token_hash');
  const otpType = searchParams.get('type');
  const rawNext = searchParams.get('next');
  const safeNext = sanitizeRedirectPath(rawNext, '/dashboard');
  const origin = new URL(request.url).origin;

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    const unavailableRedirect = NextResponse.redirect(`${origin}/login`);
    unavailableRedirect.headers.set('Cache-Control', 'private, no-store, max-age=0');
    return unavailableRedirect;
  }

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const targetRedirect = NextResponse.redirect(`${origin}${safeNext}`);
      targetRedirect.headers.set('Cache-Control', 'private, no-store, max-age=0');
      return targetRedirect;
    }
  } else if (tokenHash && otpType && VALID_OTP_TYPES.has(otpType)) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: otpType as EmailOtpType,
    });
    if (!error) {
      const targetRedirect = NextResponse.redirect(`${origin}${safeNext}`);
      targetRedirect.headers.set('Cache-Control', 'private, no-store, max-age=0');
      return targetRedirect;
    }
  }

  const loginRedirect = NextResponse.redirect(`${origin}/login`);
  loginRedirect.headers.set('Cache-Control', 'private, no-store, max-age=0');
  return loginRedirect;
}
