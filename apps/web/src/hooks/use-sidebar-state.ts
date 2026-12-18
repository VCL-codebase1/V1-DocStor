'use client';

import { createContext, useContext, useState } from 'react';
import { Grid } from 'antd';
import {
  DEMO_COMPANIES,
  DEMO_STORAGE_SUMMARY,
  DEMO_USER_PROFILE,
  DEMO_WORKSPACES,
} from '@/lib/demo-fixtures';
import type {
  CompanyOption,
  StorageSummary,
  UserProfileView,
  WorkspaceOption,
} from '@/types/presentation';

interface WorkspaceScopeValue {
  workspaces: WorkspaceOption[];
  companies: CompanyOption[];
  selectedWorkspaceId: string;
  setSelectedWorkspaceId: (id: string) => void;
  selectedCompanyId: string;
  setSelectedCompanyId: (id: string) => void;
  userProfile: UserProfileView;
  storage: StorageSummary;
}

const WorkspaceScopeContext = createContext<WorkspaceScopeValue | null>(null);

export const WorkspaceScopeProvider = WorkspaceScopeContext.Provider;

export function useWorkspaceScope(): WorkspaceScopeValue {
  const ctx = useContext(WorkspaceScopeContext);
  if (ctx) return ctx;

  return {
    workspaces: DEMO_WORKSPACES,
    companies: DEMO_COMPANIES,
    selectedWorkspaceId: DEMO_WORKSPACES[0]?.id ?? 'ws-demo-1',
    setSelectedWorkspaceId: () => undefined,
    selectedCompanyId: DEMO_COMPANIES[0]?.id ?? 'all',
    setSelectedCompanyId: () => undefined,
    userProfile: DEMO_USER_PROFILE,
    storage: DEMO_STORAGE_SUMMARY,
  };
}

export function useSidebarState() {
  const screens = Grid.useBreakpoint();
  const isDesktop = screens.lg ?? true;

  const [collapsed, setCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState(
    DEMO_WORKSPACES[0]?.id ?? 'ws-demo-1',
  );
  const [selectedCompanyId, setSelectedCompanyId] = useState(DEMO_COMPANIES[0]?.id ?? 'all');

  const toggleSidebar = () => {
    if (isDesktop) {
      setCollapsed((prev) => !prev);
    } else {
      setMobileDrawerOpen((prev) => !prev);
    }
  };

  const scopeValue: WorkspaceScopeValue = {
    workspaces: DEMO_WORKSPACES,
    companies: DEMO_COMPANIES,
    selectedWorkspaceId,
    setSelectedWorkspaceId,
    selectedCompanyId,
    setSelectedCompanyId,
    userProfile: DEMO_USER_PROFILE,
    storage: DEMO_STORAGE_SUMMARY,
  };

  return {
    isDesktop,
    collapsed,
    mobileDrawerOpen,
    setMobileDrawerOpen,
    toggleSidebar,
    scopeValue,
  };
}
