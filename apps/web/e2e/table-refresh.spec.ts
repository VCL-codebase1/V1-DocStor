import { expect, test } from '@playwright/test';
import { focusManager, QueryClient, QueryObserver } from '@tanstack/react-query';
import { standardRefresh, liveRefresh } from '../src/lib/query-refresh';
import { refreshDocumentViews } from '../src/hooks/documents/refresh-document-views';

test('returning to an open list makes no request while manual and scoped mutation refreshes still work', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { ...standardRefresh, staleTime: 0 } },
  });
  const calls: string[] = [];
  const watch = (tenant: string) =>
    new QueryObserver(client, {
      queryKey: ['documents', tenant, 'member', 'list', { page: 3, search: 'policy' }],
      queryFn: async () => {
        calls.push(tenant);
        return calls.length;
      },
    });
  const current = watch('active');
  const other = watch('other');
  client.mount();
  const unsubscribe = [current.subscribe(() => {}), other.subscribe(() => {})];
  try {
    await Promise.all([current.refetch(), other.refetch()]);
    expect(calls).toEqual(['active', 'other']);
    expect(current.getCurrentResult().isStale).toBe(true);
    expect(current.options.refetchInterval).toBe(false);
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(calls).toEqual(['active', 'other']);
    const manual = current.refetch({ cancelRefetch: false });
    expect(current.getCurrentResult().isLoading).toBe(false);
    expect(current.getCurrentResult().data).toBe(1);
    await manual;
    expect(calls).toEqual(['active', 'other', 'active']);
    refreshDocumentViews(client, 'active', 'member', { kind: 'registered' });
    await expect.poll(() => calls.length).toBe(4);
    expect(calls.at(-1)).toBe('active');
  } finally {
    unsubscribe.forEach((stop) => stop());
    client.unmount();
    client.clear();
    focusManager.setFocused(undefined);
  }
});

test('live summaries poll once a minute only while visible', () => {
  expect(liveRefresh.refetchInterval).toBe(60_000);
  expect(liveRefresh.refetchIntervalInBackground).toBe(false);
  expect(liveRefresh.refetchOnWindowFocus).toBe(false);
});
