'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowLeftOutlined, LockOutlined } from '@ant-design/icons';
import { BrandLogo } from '@/components/shared/brand-logo';

interface AuthFlowShellProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  backHref?: string;
  backLabel?: string;
  maxWidth?: number;
}

export function AuthFlowShell({
  title,
  subtitle,
  children,
  backHref = '/login',
  backLabel = 'Back to sign in',
  maxWidth = 460,
}: AuthFlowShellProps) {
  return (
    <div className="flex min-h-dvh flex-col justify-between bg-[#F8F7F4] px-4 py-6 sm:px-8">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between">
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#764E01] hover:underline"
        >
          <ArrowLeftOutlined />
          <span>{backLabel}</span>
        </Link>
        <span className="text-[12px] text-[#5F5F5F]">Store. Control. Secure.</span>
      </div>

      <main className="mx-auto my-8 w-full" style={{ maxWidth }}>
        <div className="rounded-2xl border border-[#E8E4DD] bg-white p-6 shadow-xs sm:p-8">
          <div className="mb-6 text-center">
            <BrandLogo variant="auth" />
            <h1 className="mt-3 mb-1.5 text-[24px] font-bold tracking-[-0.02em] text-[#29251F]">
              {title}
            </h1>
            <p className="m-0 text-[13.5px] text-[#5F5F5F]">{subtitle}</p>
          </div>
          {children}
        </div>
        <div className="mt-4 flex items-center justify-center gap-1.5 text-[12px] text-[#5F5F5F]">
          <LockOutlined />
          <span>Protected by organisation access controls and encrypted sessions.</span>
        </div>
      </main>

      <footer className="text-center text-[12px] text-[#5F5F5F]">
        © 2026 V1-DocStor · Enterprise Document Control & Governance
      </footer>
    </div>
  );
}
