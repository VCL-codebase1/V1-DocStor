'use client';

import type { ReactNode } from 'react';
import { Button, Card, Empty, Result, Skeleton } from 'antd';

interface LoadingStateProps {
  rows?: number;
}

export function LoadingState({ rows = 5 }: LoadingStateProps) {
  return (
    <Card>
      <Skeleton active paragraph={{ rows }} />
    </Card>
  );
}

interface EmptyStateProps {
  title: string;
  description?: string;
  action?: ReactNode;
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <Card>
      <Empty
        description={
          <div className="space-y-1">
            <div className="font-medium text-[#1F2937]">{title}</div>
            {description ? <div className="text-sm text-[#5F5F5F]">{description}</div> : null}
          </div>
        }
      >
        {action}
      </Empty>
    </Card>
  );
}

interface ErrorStateProps {
  title?: string;
  description?: string;
  onRetry?: () => void;
}

export function ErrorState({
  title = 'Unable to load records',
  description = 'An unexpected error occurred while loading this view.',
  onRetry,
}: ErrorStateProps) {
  return (
    <Card>
      <Result
        status="error"
        title={title}
        subTitle={description}
        extra={
          onRetry ? (
            <Button type="primary" onClick={onRetry}>
              Retry
            </Button>
          ) : null
        }
      />
    </Card>
  );
}
