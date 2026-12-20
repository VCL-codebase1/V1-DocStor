'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { ClockCircleOutlined } from '@ant-design/icons';
import { Button, Modal } from 'antd';
import { sanitizeRedirectPath } from '@v1-docstor/contracts';
import { subscribeSessionExpired, type SessionExpiryDetail } from '@/lib/session-expiry';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { BRAND_COLORS } from '@/theme/brand-theme';

const PUBLIC_AUTH_PREFIXES = [
  '/login',
  '/forgot-password',
  '/reset-password',
  '/auth/activate',
  '/auth/callback',
];

const REDIRECT_SECONDS = 6;

function isPublicAuthPath(pathname: string): boolean {
  return PUBLIC_AUTH_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function SessionTimeoutGuard() {
  const pathname = usePathname() ?? '/';
  const router = useRouter();
  const queryClient = useQueryClient();
  const handledRef = useRef(false);
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<SessionExpiryDetail | null>(null);
  const [countdown, setCountdown] = useState(REDIRECT_SECONDS);

  const redirectToLogin = useCallback(
    (reason: 'session_expired' | 'session_idle') => {
      const currentTarget =
        typeof window !== 'undefined'
          ? `${window.location.pathname}${window.location.search}`
          : pathname;
      const safeNext = sanitizeRedirectPath(currentTarget, '/dashboard');
      setOpen(false);
      router.replace(`/login?reason=${reason}&next=${encodeURIComponent(safeNext)}`);
      router.refresh();
    },
    [pathname, router],
  );

  useEffect(() => {
    if (isPublicAuthPath(pathname)) {
      handledRef.current = false;
    }
  }, [pathname]);

  useEffect(() => {
    return subscribeSessionExpired((nextDetail) => {
      if (handledRef.current || isPublicAuthPath(pathname)) {
        return;
      }
      handledRef.current = true;
      setDetail(nextDetail);
      setCountdown(REDIRECT_SECONDS);
      setOpen(true);

      queryClient.clear();
      const supabase = getSupabaseBrowserClient();
      if (supabase) {
        void supabase.auth.signOut().catch(() => undefined);
      }
    });
  }, [pathname, queryClient]);

  useEffect(() => {
    if (!open || !detail) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          redirectToLogin(detail.reason);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, detail, redirectToLogin]);

  const description =
    detail?.reason === 'session_idle'
      ? 'Your session timed out due to inactivity to protect your workspace.'
      : 'Your session has expired. Please sign in again to continue.';

  if (!open) {
    return null;
  }

  return (
    <Modal
      open={open}
      centered
      closable={false}
      mask={{ closable: false }}
      keyboard={false}
      title={
        <span className="flex items-center gap-2 text-[16px] font-semibold text-[#29251F]">
          <ClockCircleOutlined style={{ color: BRAND_COLORS.brownPrimary }} />
          Session timed out
        </span>
      }
      footer={[
        <Button
          key="signin"
          type="primary"
          onClick={() => redirectToLogin(detail?.reason ?? 'session_expired')}
          style={{
            backgroundColor: BRAND_COLORS.brownPrimary,
            borderColor: BRAND_COLORS.brownPrimary,
          }}
        >
          Sign in again
        </Button>,
      ]}
    >
      <p className="mb-2 text-[14px] text-[#29251F]">{description}</p>
      <p className="mb-0 text-[12.5px] text-[#5F5F5F]">
        Redirecting you to the sign-in page in {countdown} second{countdown === 1 ? '' : 's'}…
      </p>
    </Modal>
  );
}
