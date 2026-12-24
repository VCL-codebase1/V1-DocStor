'use client';
import { RefreshButton, type RefreshTargets } from '@/components/shared/refresh-button';

import { usePathname } from 'next/navigation';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowLeftOutlined } from '@ant-design/icons';

interface PlatformPageHeaderProps {
  title: string;
  subtitle: string;
  backHref?: string;
  backLabel?: string;
  badges?: ReactNode;
  actions?: ReactNode;
  refresh?: RefreshTargets;
}

export function PlatformPageHeader({
  title,
  subtitle,
  backHref,
  backLabel,
  badges,
  actions,
  refresh,
}: PlatformPageHeaderProps) {
  const path = usePathname();
  const parent = backHref ?? (path !== '/platform' ? '/platform' : undefined);
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div>
        {parent ? (
          <Link
            href={parent}
            className="mb-2 inline-flex items-center gap-1.5 text-[13px] font-medium text-[#764E01]"
          >
            <ArrowLeftOutlined /> {backLabel ?? 'Back to platform'}
          </Link>
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="m-0 text-[22px] font-bold tracking-[-0.02em] text-[#29251F] sm:text-[24px]">
            {title}
          </h1>
          {badges}
        </div>
        <p className="mt-1 mb-0 text-[13.5px] text-[#5F5F5F]">{subtitle}</p>
      </div>
      {refresh || actions ? (
        <div className="flex flex-wrap items-center gap-2.5">
          {refresh && <RefreshButton queries={refresh} />}
          {actions}
        </div>
      ) : null}
    </div>
  );
}
