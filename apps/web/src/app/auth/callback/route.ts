import type { EmailOtpType } from '@supabase/supabase-js';
import { sanitizeRedirectPath } from '@v1-docstor/contracts';
import { NextResponse, type NextRequest } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const VALID_OTP_TYPES = new Map<string, EmailOtpType>([
  ['invite', 'invite'],
  ['signup', 'signup'],
  ['recovery', 'recovery'],
  ['magiclink', 'magiclink'],
  ['email', 'email'],
]);

type ServerSupabaseClient = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;
type CallbackVerifier = () => Promise<{ error: unknown }>;

function redirectWithNoStore(url: string): NextResponse {
  const response = NextResponse.redirect(url);
  response.headers.set('Cache-Control', 'private, no-store, max-age=0');
  return response;
}

function selectCallbackVerifier(
  supabase: ServerSupabaseClient,
  searchParams: URLSearchParams,
): CallbackVerifier {
  const code = searchParams.get('code')?.trim() ?? '';
  if (code.length > 0) {
    return () => supabase.auth.exchangeCodeForSession(code);
  }

  const tokenHash = searchParams.get('token_hash')?.trim() ?? '';
  const otpType = VALID_OTP_TYPES.get(searchParams.get('type') ?? '');
  if (tokenHash.length > 0 && otpType !== undefined) {
    return () => supabase.auth.verifyOtp({ token_hash: tokenHash, type: otpType });
  }

  throw new Error('Missing or unsupported authentication callback credentials.');
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const requestUrl = new URL(request.url);
  const { searchParams, origin } = requestUrl;
  const safeNextPath = sanitizeRedirectPath(searchParams.get('next'), '/dashboard');

  const targetUrl = new URL(`${origin}${safeNextPath}`);
  const invitation = searchParams.get('invitation');
  const scope = searchParams.get('scope');
  if (invitation && !targetUrl.searchParams.has('invitation')) {
    targetUrl.searchParams.set('invitation', invitation);
  }
  if (scope && !targetUrl.searchParams.has('scope')) {
    targetUrl.searchParams.set('scope', scope);
  }
  const safeNext = `${targetUrl.pathname}${targetUrl.search}`;

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return redirectWithNoStore(`${origin}/login`);
  }

  try {
    const verify = selectCallbackVerifier(supabase, searchParams);
    const { error } = await verify();
    if (error) {
      throw error;
    }
    return redirectWithNoStore(`${origin}${safeNext}`);
  } catch {
    return redirectWithNoStore(`${origin}/login`);
  }
}
