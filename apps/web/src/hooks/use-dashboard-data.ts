'use client';

import { useMemo, useState, useSyncExternalStore } from 'react';
import { useWorkspaceScope } from '@/hooks/use-sidebar-state';
import { buildDemoDashboardData } from '@/lib/demo-fixtures';
import type { ViewStateMode } from '@/types/presentation';

const emptySubscribe = () => () => {};

function getGreetingForHour(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function readStateQuery(): ViewStateMode {
  if (typeof window === 'undefined') return 'ready';
  const param = new URLSearchParams(window.location.search).get('state');
  return param === 'empty' || param === 'loading' || param === 'error' ? param : 'ready';
}

export function useDashboardData() {
  const { selectedCompanyId } = useWorkspaceScope();
  const [overrideState, setOverrideState] = useState<ViewStateMode | null>(null);

  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const viewState: ViewStateMode = overrideState ?? (isClient ? readStateQuery() : 'ready');
  const greeting = isClient ? getGreetingForHour(new Date().getHours()) : 'Welcome';
  const data = useMemo(() => buildDemoDashboardData(selectedCompanyId), [selectedCompanyId]);

  return {
    viewState,
    resetViewState: () => setOverrideState('ready'),
    greeting,
    data,
  };
}
