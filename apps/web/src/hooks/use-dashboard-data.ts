'use client';

import { useMemo, useState, useSyncExternalStore } from 'react';
import { useAuthSession } from '@/hooks/use-auth-session';
import { useWorkspaceScope } from '@/hooks/use-sidebar-state';
import { buildDemoDashboardData } from '@/lib/demo-fixtures';
import type { MasterDashboardData, ViewStateMode } from '@/types/presentation';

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

function buildLiveTenantEmptyDashboard(params: {
  displayName: string;
  workspaceName: string;
}): MasterDashboardData {
  return {
    isDemo: false,
    userDisplayName: params.displayName,
    workspaceName: params.workspaceName,
    companyScopeLabel: 'All companies',
    metrics: [
      {
        key: 'total',
        label: 'Total documents',
        value: 0,
        caption: 'No controlled records yet',
        tone: 'brand',
        availability: 'available',
      },
      {
        key: 'pending',
        label: 'Pending approvals',
        value: 0,
        caption: 'Nothing awaiting approval',
        tone: 'warning',
        availability: 'available',
      },
      {
        key: 'expiring',
        label: 'Expiring in 30 days',
        value: 0,
        caption: 'No upcoming renewals',
        tone: 'danger',
        availability: 'available',
      },
      {
        key: 'overdue',
        label: 'Overdue reviews',
        value: 0,
        caption: 'All reviews up to date',
        tone: 'info',
        availability: 'available',
      },
    ],
    companyDistribution: [],
    lifecycleTotal: 0,
    lifecycleHeadlineCount: 0,
    lifecycleHeadlinePercent: 0,
    lifecycleSegments: [
      { status: 'effective', label: 'Current approved', count: 0, percentage: 0 },
      { status: 'draft', label: 'Draft', count: 0, percentage: 0 },
      { status: 'pending_approval', label: 'Pending approval', count: 0, percentage: 0 },
      { status: 'archived', label: 'Archived', count: 0, percentage: 0 },
    ],
    needsAttention: [],
    recentActivity: [],
    capabilities: {
      canCreateDocument: false,
      canExportReport: false,
      canManageFolders: false,
      canBulkModify: false,
    },
  };
}

export function useDashboardData() {
  const { selectedCompanyId } = useWorkspaceScope();
  const { userContext } = useAuthSession();
  const [overrideState, setOverrideState] = useState<ViewStateMode | null>(null);

  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const activeWorkspace = userContext?.activeWorkspace;
  const isRealTenantWorkspace = Boolean(
    activeWorkspace?.workspaceType === 'tenant' &&
    activeWorkspace.tenantSlug &&
    !activeWorkspace.tenantSlug.endsWith('-demo'),
  );

  const viewState: ViewStateMode = overrideState ?? (isClient ? readStateQuery() : 'ready');
  const greeting = isClient ? getGreetingForHour(new Date().getHours()) : 'Welcome';

  const data = useMemo(() => {
    if (isRealTenantWorkspace && activeWorkspace) {
      return buildLiveTenantEmptyDashboard({
        displayName: userContext?.displayName ?? 'Administrator',
        workspaceName: activeWorkspace.tenantName,
      });
    }
    return buildDemoDashboardData(selectedCompanyId);
  }, [activeWorkspace, isRealTenantWorkspace, selectedCompanyId, userContext?.displayName]);

  return {
    viewState,
    resetViewState: () => setOverrideState('ready'),
    greeting,
    data,
    isDemoTenant: !isRealTenantWorkspace,
  };
}
