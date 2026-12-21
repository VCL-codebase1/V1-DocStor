'use client';

import { createContext, useContext, useMemo, useState } from 'react';
import { Grid } from 'antd';
import { useAuthSession } from '@/hooks/use-auth-session';
import {
  DEMO_COMPANIES,
  DEMO_STORAGE_SUMMARY,
  DEMO_USER_PROFILE,
  DEMO_WORKSPACES,
} from '@/lib/demo-fixtures';
import { isDemoTenantWorkspace } from '@/lib/workspace-mode';
import type {
  CompanyOption,
  StorageSummary,
  UserProfileView,
  WorkspaceOption,
} from '@/types/presentation';

interface WorkspaceScopeValue {
  isDemoTenant: boolean;
  workspaces: WorkspaceOption[];
  companies: CompanyOption[];
  selectedWorkspaceId: string;
  setSelectedWorkspaceId: (id: string) => void;
  selectedCompanyId: string;
  setSelectedCompanyId: (id: string) => void;
  userProfile: UserProfileView;
  storage: StorageSummary;
}

const EMPTY_USER_PROFILE: UserProfileView = {
  displayName: 'User',
  initials: 'U',
  accessScopeLabel: '',
  isDemo: false,
};

const EMPTY_STORAGE_SUMMARY: StorageSummary = {
  usedGb: 0,
  quotaGb: 0,
  isDemo: false,
};

const WorkspaceScopeContext = createContext<WorkspaceScopeValue | null>(null);

export const WorkspaceScopeProvider = WorkspaceScopeContext.Provider;

function computeInitials(name: string, fallback = 'WS'): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '');
  return parts.join('') || fallback;
}

function bytesToGb(rawBytes: string | undefined): number {
  if (!rawBytes) return 0;
  const numeric = Number(rawBytes);
  if (!Number.isFinite(numeric) || numeric <= 0) return 0;
  const gb = numeric / 1024 ** 3;
  return Number.isInteger(gb) ? gb : Math.round(gb * 10) / 10;
}

export function useWorkspaceScope(): WorkspaceScopeValue {
  const ctx = useContext(WorkspaceScopeContext);
  if (ctx) return ctx;

  return {
    isDemoTenant: false,
    workspaces: [],
    companies: [],
    selectedWorkspaceId: '',
    setSelectedWorkspaceId: () => undefined,
    selectedCompanyId: 'all',
    setSelectedCompanyId: () => undefined,
    userProfile: EMPTY_USER_PROFILE,
    storage: EMPTY_STORAGE_SUMMARY,
  };
}

export function useSidebarState() {
  const screens = Grid.useBreakpoint();
  const isDesktop = screens.lg ?? true;
  const { userContext } = useAuthSession();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [demoWorkspaceId, setDemoWorkspaceId] = useState(DEMO_WORKSPACES[0]?.id ?? 'ws-demo-1');
  const [selectedCompanyId, setSelectedCompanyId] = useState('all');

  const isDemoTenant = isDemoTenantWorkspace(userContext);

  const toggleSidebar = () => {
    if (isDesktop) {
      setCollapsed((prev) => !prev);
    } else {
      setMobileDrawerOpen((prev) => !prev);
    }
  };

  const scopeValue = useMemo<WorkspaceScopeValue>(() => {
    if (isDemoTenant) {
      return {
        isDemoTenant: true,
        workspaces: DEMO_WORKSPACES,
        companies: DEMO_COMPANIES,
        selectedWorkspaceId: demoWorkspaceId,
        setSelectedWorkspaceId: setDemoWorkspaceId,
        selectedCompanyId,
        setSelectedCompanyId,
        userProfile: DEMO_USER_PROFILE,
        storage: DEMO_STORAGE_SUMMARY,
      };
    }

    const activeWorkspace = userContext?.activeWorkspace;
    const realWorkspaces: WorkspaceOption[] = (userContext?.availableWorkspaces ?? [])
      .filter((ws) => ws.workspaceType === 'tenant' && Boolean(ws.tenantId))
      .map((ws) => ({
        id: ws.tenantId ?? '',
        name: ws.tenantName,
        initials: computeInitials(ws.tenantName, 'WS'),
        scopeLabel: 'All companies',
      }));

    const companyMap = new Map<string, CompanyOption>();
    for (const company of activeWorkspace?.authorisedCompanies ?? []) {
      companyMap.set(company.id, {
        id: company.id,
        name: company.displayName,
        code: company.companyCode,
      });
    }
    for (const role of activeWorkspace?.roles ?? []) {
      if (role.companyId && role.companyName && !companyMap.has(role.companyId)) {
        companyMap.set(role.companyId, {
          id: role.companyId,
          name: role.companyName,
          code: computeInitials(role.companyName, 'CO'),
        });
      }
    }
    const realCompanies: CompanyOption[] = [
      { id: 'all', name: 'All companies', code: 'ALL' },
      ...Array.from(companyMap.values()),
    ];

    const displayName = userContext?.displayName ?? 'User';
    const realUserProfile: UserProfileView = {
      displayName,
      initials: computeInitials(displayName, 'U'),
      accessScopeLabel: activeWorkspace?.tenantName ?? userContext?.email ?? '',
      isDemo: false,
    };

    const storageSummary = activeWorkspace?.storageSummary;
    const realStorage: StorageSummary = storageSummary
      ? {
          usedGb: bytesToGb(storageSummary.usedBytes),
          quotaGb: bytesToGb(storageSummary.allocatedQuotaBytes),
          isDemo: false,
        }
      : EMPTY_STORAGE_SUMMARY;

    const activeTenantId = activeWorkspace?.tenantId ?? realWorkspaces[0]?.id ?? '';
    const validCompanyId = realCompanies.some((c) => c.id === selectedCompanyId)
      ? selectedCompanyId
      : 'all';

    return {
      isDemoTenant: false,
      workspaces: realWorkspaces,
      companies: realCompanies,
      selectedWorkspaceId: activeTenantId,
      setSelectedWorkspaceId: () => undefined,
      selectedCompanyId: validCompanyId,
      setSelectedCompanyId,
      userProfile: realUserProfile,
      storage: realStorage,
    };
  }, [demoWorkspaceId, isDemoTenant, selectedCompanyId, userContext]);

  return {
    isDesktop,
    collapsed,
    mobileDrawerOpen,
    setMobileDrawerOpen,
    toggleSidebar,
    scopeValue,
  };
}
