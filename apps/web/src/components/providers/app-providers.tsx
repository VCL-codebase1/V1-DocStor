'use client';
import { standardRefresh } from '@/lib/query-refresh';

import { useState, type ReactNode } from 'react';
import { StyleProvider } from '@ant-design/cssinjs';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App as AntdApp, ConfigProvider } from 'antd';
import { StepUpProvider } from './step-up-provider';
import { SessionTimeoutGuard } from '@/components/providers/session-timeout-guard';
import { ApiRequestError } from '@/lib/api-client';
import { v1DocStorTheme } from '@/theme/brand-theme';

interface AppProvidersProps {
  children: ReactNode;
}

export function AppProviders({ children }: AppProvidersProps) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            ...standardRefresh,
            retry: (failureCount, error) => {
              if (
                error instanceof ApiRequestError &&
                (error.status === 401 || error.status === 403)
              ) {
                return false;
              }
              return failureCount < 1;
            },
          },
        },
      }),
  );

  return (
    <StyleProvider layer>
      <ConfigProvider theme={v1DocStorTheme}>
        <AntdApp>
          <QueryClientProvider client={queryClient}>
            <SessionTimeoutGuard />
            <StepUpProvider />
            {children}
          </QueryClientProvider>
        </AntdApp>
      </ConfigProvider>
    </StyleProvider>
  );
}
