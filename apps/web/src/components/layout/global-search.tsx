'use client';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { AutoComplete, Button, Grid, Popover } from 'antd';
import { SearchOutlined } from '@ant-design/icons';
import { useRouter } from 'next/navigation';
import { useDocuments } from '@/hooks/documents/use-documents';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';

export function GlobalSearch() {
  const router = useRouter();
  const { hasPermission } = useTenantApi();
  const allowed = hasPermission('document:read');
  const desktop = Grid.useBreakpoint().lg;
  const ref = useRef<ComponentRef<typeof AutoComplete>>(null);
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [term, setTerm] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setTerm(value.trim()), 300);
    return () => clearTimeout(timer);
  }, [value]);
  useEffect(() => {
    if (!allowed) return;
    function shortcut(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(true);
        requestAnimationFrame(() => ref.current?.focus());
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [allowed]);
  const results = useDocuments(
    { search: term, pageSize: 6 },
    allowed && !!term && term === value.trim(),
  );
  if (!allowed) return null;
  const waiting = term !== value.trim() || results.isLoading;
  const hits = waiting || results.isError ? [] : (results.data?.items ?? []);
  const all = '/documents?search=' + encodeURIComponent(value.trim());
  const input = (
    <AutoComplete
      ref={ref}
      style={{ width: desktop ? 270 : 'min(76vw, 300px)' }}
      value={value}
      onSearch={(next) => setValue(next.slice(0, 160))}
      defaultActiveFirstOption={false}
      aria-label="Global document search"
      placeholder="Search documents"
      prefix={<SearchOutlined />}
      suffix={<kbd>Ctrl K</kbd>}
      onInputKeyDown={(e) => {
        if (e.key === 'Enter' && !e.currentTarget.getAttribute('aria-activedescendant')) {
          e.preventDefault();
          setOpen(false);
          router.push(all);
          setValue('');
        }
      }}
      onSelect={(path) => {
        setValue('');
        setOpen(false);
        router.push(path);
      }}
      options={
        value.trim()
          ? [
              ...(hits.length
                ? hits.map((d) => ({
                    value: '/documents/' + d.id,
                    label: (
                      <div className="truncate">
                        {d.reference} / {d.title}
                      </div>
                    ),
                  }))
                : [
                    {
                      disabled: true,
                      value: 'status',
                      label: waiting
                        ? 'Searching...'
                        : results.isError
                          ? 'Search unavailable'
                          : 'No results',
                    },
                  ]),
              { value: all, label: 'View all results' },
            ]
          : []
      }
    />
  );
  return desktop ? (
    input
  ) : (
    <Popover trigger="click" open={open} onOpenChange={setOpen} content={input}>
      <Button aria-label="Search documents" icon={<SearchOutlined />} />
    </Popover>
  );
}
