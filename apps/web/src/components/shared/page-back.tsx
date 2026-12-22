'use client';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { Button } from 'antd';

function BackLink({ href, label = 'Back' }: { href: string; label?: string }) {
  return (
    <Link href={href} className="mb-2 inline-flex items-center gap-1.5 text-sm font-medium">
      <ArrowLeftOutlined />
      {label}
    </Link>
  );
}

function DocumentReturn() {
  const params = useSearchParams();
  const target = params.get('returnTo') ?? '';
  const safe = ['/documents', '/favourites', '/governance/reports'].some(
    (path) => target === path || target.startsWith(path + '?'),
  );
  return (
    <BackLink
      href={safe ? target : '/documents'}
      label={
        target === '/governance/reports'
          ? 'Back to reports'
          : target.startsWith('/favourites')
            ? 'Back to favourites'
            : 'Back to documents'
      }
    />
  );
}

export function PageBack() {
  const path = usePathname();
  if (
    path === '/dashboard' ||
    path === '/platform' ||
    /^\/(organisation\/companies|administration\/(roles|users))\/[^/]+$/.test(path)
  )
    return null;
  if (path.startsWith('/documents/libraries/'))
    return <BackLink href="/documents/libraries" label="Back to libraries" />;
  if (path.startsWith('/documents/') && /\/(versions|access)$/.test(path))
    return <BackLink href={path.slice(0, path.lastIndexOf('/'))} label="Back to document" />;
  if (path.startsWith('/documents/'))
    return (
      <Suspense fallback={<BackLink href="/documents" />}>
        <DocumentReturn />
      </Suspense>
    );
  if (path === '/favourites') return <BackLink href="/documents" label="Back to documents" />;
  if (path.startsWith('/administration/'))
    return <BackLink href="/administration" label="Back to administration" />;
  return <BackLink href="/dashboard" label="Back to dashboard" />;
}

export function FolderBack({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <Button
      type="link"
      size="small"
      icon={<ArrowLeftOutlined />}
      onClick={onClick}
      style={{ paddingInline: 0, marginBottom: 6 }}
    >
      {label}
    </Button>
  );
}
