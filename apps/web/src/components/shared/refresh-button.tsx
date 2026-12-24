'use client';

import { useState } from 'react';
import { ReloadOutlined } from '@ant-design/icons';
import type { UseQueryResult } from '@tanstack/react-query';
import { App, Button } from 'antd';

export type RefreshTargets = readonly Pick<UseQueryResult, 'isEnabled' | 'isLoading' | 'refetch'>[];

export function RefreshButton({ queries, size }: { queries: RefreshTargets; size?: 'small' }) {
  const { message } = App.useApp();
  const [refreshing, setRefreshing] = useState(false);
  const enabled = queries.filter((query) => query.isEnabled);

  // Keep the button quiet for background updates. A disabled query can depend
  // on a permission or selection, so never force it to fetch manually.
  async function refresh() {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const results = await Promise.allSettled(
        enabled.map((query) => query.refetch({ cancelRefetch: false, throwOnError: true })),
      );
      if (results.some((result) => result.status === 'rejected')) {
        message.error('Some data could not be refreshed. Please try again.');
      }
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <Button
      size={size}
      aria-label="Refresh"
      icon={<ReloadOutlined aria-hidden />}
      onClick={refresh}
      loading={refreshing}
      disabled={!enabled.length || enabled.some((query) => query.isLoading)}
    >
      Refresh
    </Button>
  );
}
