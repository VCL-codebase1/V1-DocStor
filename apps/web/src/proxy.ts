import { createServerClient } from '@supabase/ssr';
import { sanitizeRedirectPath } from '@v1-docstor/contracts';
import { NextResponse, type NextRequest } from 'next/server';

const PROTECTED_PREFIXES = [
  '/dashboard',
  '/documents',
  '/governance',
  '/organisation',
  '/administration',
  '/settings',
  '/tasks',
  '/notifications',
  '/my-access',
  '/favourites',
  '/platform',
  '/auth/select-workspace',
  '/auth/mfa',
];

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

function redirectToLogin(request: NextRequest, pathname: string, search: string): NextResponse {
  const loginUrl = new URL('/login', request.url);
  const safeTarget = sanitizeRedirectPath(`${pathname}${search}`, '/dashboard');
  if (safeTarget !== '/login') {
    loginUrl.searchParams.set('next', safeTarget);
  }
  const redirectResponse = NextResponse.redirect(loginUrl);
  redirectResponse.headers.set('Cache-Control', 'private, no-store, max-age=0');
  return redirectResponse;
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;

  if (!isProtectedPath(pathname)) {
    return NextResponse.next();
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabasePublishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();

  // Fail closed on protected routes whenever Supabase auth configuration is absent.
  if (!supabaseUrl || !supabasePublishableKey) {
    return redirectToLogin(request, pathname, search);
  }

  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabase = createServerClient(supabaseUrl, supabasePublishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        response = NextResponse.next({
          request: {
            headers: request.headers,
          },
        });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return redirectToLogin(request, pathname, search);
  }

  response.headers.set('Cache-Control', 'private, no-store, max-age=0');
  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|images/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
