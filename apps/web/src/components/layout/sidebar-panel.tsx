'use client';

import Link from 'next/link';
import { useMyAccess } from '@/hooks/account/use-my-access';
import { roleLabel } from '@/components/account/my-access/access-labels';
import {
  IdcardOutlined,
  CheckOutlined,
  DownOutlined,
  LogoutOutlined,
  MoreOutlined,
  SafetyCertificateOutlined,
  SwapOutlined,
} from '@ant-design/icons';
import { Avatar, Dropdown, Menu, Progress, Tooltip, type MenuProps } from 'antd';
import { NAV_GROUP_LABELS, NAV_ITEMS } from '@/components/layout/navigation';
import { BrandLogo } from '@/components/shared/brand-logo';
import { useAuthSession } from '@/hooks/use-auth-session';
import { useWorkspaceScope } from '@/hooks/use-sidebar-state';
import { BRAND_COLORS } from '@/theme/brand-theme';
import type { NavGroupId } from '@/types/navigation';

interface SidebarPanelProps {
  collapsed: boolean;
  activeKey: string;
  onNavigate: (href: string) => void;
}

const GROUP_ORDER: NavGroupId[] = ['workspace', 'governance', 'administration'];

export function SidebarPanel({ collapsed, activeKey, onNavigate }: SidebarPanelProps) {
  const {
    isDemoTenant,
    workspaces,
    companies,
    selectedWorkspaceId,
    selectedCompanyId,
    setSelectedCompanyId,
    userProfile,
    storage,
  } = useWorkspaceScope();
  const { userContext, signOut } = useAuthSession();

  const effectivePermissions = userContext?.effectivePermissions ?? null;
  const tenantScopedPermissions = userContext?.tenantScopedPermissions ?? effectivePermissions;
  const visibleDisplayName = userContext?.displayName ?? userProfile.displayName;
  // Observe the page's snapshot without requesting it on every workspace screen.
  const access = useMyAccess(false);
  const workspace = userContext?.activeWorkspace;
  const isTenant = workspace?.workspaceType === 'tenant';
  const visibleScopeLabel = isTenant
    ? roleLabel(access.data?.roles.map((r) => r.name) ?? workspace.roles.map((r) => r.roleName))
    : (workspace?.tenantName ?? userProfile.accessScopeLabel);
  const visibleInitials =
    visibleDisplayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || userProfile.initials;

  const activeWorkspace = workspaces.find((w) => w.id === selectedWorkspaceId) ?? workspaces[0];
  const activeCompany = companies.find((c) => c.id === selectedCompanyId) ?? companies[0];
  const storagePercent =
    storage.quotaGb > 0 ? Math.min(100, Math.round((storage.usedGb / storage.quotaGb) * 100)) : 0;

  const userFooterMenuItems: MenuProps['items'] = [
    ...(isTenant
      ? [
          {
            key: 'my-access',
            icon: <IdcardOutlined />,
            label: 'My Access',
            onClick: () => onNavigate('/my-access'),
          },
        ]
      : []),
    {
      key: 'switch-workspace',
      icon: <SwapOutlined />,
      label: <Link href="/auth/select-workspace">Switch workspace</Link>,
    },
    {
      key: 'mfa-enrol',
      icon: <SafetyCertificateOutlined />,
      label: <Link href="/auth/mfa/enrol">Security &amp; MFA</Link>,
    },
    { type: 'divider' },
    {
      key: 'sign-out',
      icon: <LogoutOutlined />,
      danger: true,
      label: 'Sign out',
      onClick: () => void signOut(),
    },
  ];

  const companyDropdownItems: MenuProps['items'] = companies.map((company) => ({
    key: company.id,
    label: (
      <div className="flex min-w-44 items-center justify-between gap-3">
        <span>{company.name}</span>
        {company.id === selectedCompanyId ? (
          <CheckOutlined style={{ color: BRAND_COLORS.brownPrimary, fontSize: 12 }} />
        ) : null}
      </div>
    ),
    onClick: () => setSelectedCompanyId(company.id),
  }));

  const menuItems: MenuProps['items'] = GROUP_ORDER.map((groupId) => ({
    type: 'group' as const,
    key: groupId,
    label: collapsed ? undefined : NAV_GROUP_LABELS[groupId],
    children: NAV_ITEMS.filter((item) => {
      if (item.group !== groupId) return false;
      const permissionPool = item.requireTenantScope
        ? tenantScopedPermissions
        : effectivePermissions;
      if (!permissionPool || permissionPool.length === 0) {
        return isDemoTenant || (!item.requiredPermission && !item.requiredAnyPermissions);
      }
      if (item.requiredAnyPermissions && item.requiredAnyPermissions.length > 0) {
        return item.requiredAnyPermissions.some((code) => permissionPool.includes(code));
      }
      if (item.requiredPermission) {
        return permissionPool.includes(item.requiredPermission);
      }
      return true;
    }).map((item) => ({
      key: item.key,
      icon: item.icon,
      label: (
        <span className={item.implemented ? 'text-white' : 'text-white/85'}>{item.label}</span>
      ),
    })),
  })).filter((group) => group.children.length > 0);

  return (
    <div
      className="flex h-full flex-col text-white"
      style={{
        background: `linear-gradient(180deg, ${BRAND_COLORS.brownPrimary} 0%, ${BRAND_COLORS.brownDark} 100%)`,
      }}
    >
      <div className={collapsed ? 'flex justify-center px-2 pt-2.5 pb-1.5' : 'px-3 pt-2.5 pb-1.5'}>
        <Link href="/dashboard" aria-label="Docstor Home" className="block no-underline">
          <BrandLogo variant={collapsed ? 'compact' : 'sidebar'} />
        </Link>
      </div>

      {!collapsed ? (
        <div className="px-3 pb-1">
          <Dropdown
            menu={{ items: companyDropdownItems, selectedKeys: [selectedCompanyId] }}
            trigger={['click']}
            placement="bottomLeft"
          >
            <button
              type="button"
              aria-label={
                isDemoTenant
                  ? 'Company scope selector (Demo)'
                  : 'Workspace & company scope selector'
              }
              className="flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] border border-white/10 bg-white/[0.11] px-2.5 py-2 text-left transition hover:bg-white/[0.16]"
            >
              <Avatar
                size={28}
                style={{
                  backgroundColor: BRAND_COLORS.sunsetYellow,
                  color: BRAND_COLORS.sunsetYellowInk,
                  fontWeight: 700,
                  fontSize: 11,
                  flexShrink: 0,
                }}
              >
                {activeWorkspace?.initials ?? 'WS'}
              </Avatar>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12.5px] font-semibold leading-tight text-white">
                  {activeWorkspace?.name ?? 'Workspace'}
                </div>
                <div className="mt-0.5 truncate text-[11px] font-normal leading-tight text-white/75">
                  {activeCompany?.name ?? activeWorkspace?.scopeLabel ?? 'All companies'}
                </div>
              </div>
              <DownOutlined className="shrink-0 text-[10px] text-white/75" />
            </button>
          </Dropdown>
        </div>
      ) : null}

      <div data-testid="sidebar-nav-scroll" className="flex-1 overflow-y-auto py-0.5">
        <Menu
          mode="inline"
          inlineCollapsed={collapsed}
          className="v1-sidebar-menu"
          selectedKeys={activeKey ? [activeKey] : []}
          items={menuItems}
          onClick={({ key }) => onNavigate(key)}
          style={{ borderInlineEnd: 0 }}
        />
      </div>

      <div className="border-t border-white/15 px-3 pt-2 pb-2">
        {!collapsed && (storage.isDemo || userContext?.activeWorkspace?.storageSummary) ? (
          <div className="mb-2 border-b border-white/12 pb-2">
            <div className="mb-1 flex items-center justify-between text-[11px] text-white/85">
              <span>{storage.isDemo ? 'Storage (Demo)' : 'Storage'}</span>
              <span className="font-semibold">{storagePercent}%</span>
            </div>
            <Progress
              percent={storagePercent}
              showInfo={false}
              size="small"
              strokeColor={BRAND_COLORS.sunsetYellow}
              railColor="rgba(255,255,255,0.2)"
            />
            <div className="mt-0.5 text-[10.5px] text-white/85">
              {storage.quotaGb > 0
                ? `${storage.usedGb} GB of ${storage.quotaGb} GB used`
                : 'Quota syncing'}
            </div>
          </div>
        ) : null}

        <Tooltip title={collapsed ? `${visibleDisplayName} (${visibleScopeLabel})` : undefined}>
          <Dropdown menu={{ items: userFooterMenuItems }} trigger={['click']} placement="topRight">
            <button
              type="button"
              aria-label="Account and sign out menu"
              className={`flex w-full cursor-pointer items-center rounded-lg border-0 bg-transparent py-0.5 text-left text-white transition hover:bg-white/10 ${
                collapsed ? 'justify-center px-0' : 'gap-2.5 px-1'
              }`}
            >
              <Avatar
                size={30}
                style={{
                  backgroundColor: BRAND_COLORS.sunsetYellow,
                  color: BRAND_COLORS.sunsetYellowInk,
                  fontWeight: 700,
                  fontSize: 11.5,
                  flexShrink: 0,
                }}
              >
                {visibleInitials}
              </Avatar>
              {!collapsed ? (
                <>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12.5px] font-semibold leading-tight text-white">
                      {visibleDisplayName}
                    </div>
                    <div
                      title={visibleScopeLabel}
                      className="mt-0.5 truncate text-[10.5px] leading-tight text-white/85"
                    >
                      {visibleScopeLabel}
                    </div>
                  </div>
                  <MoreOutlined className="text-white/85" />
                </>
              ) : null}
            </button>
          </Dropdown>
        </Tooltip>
      </div>
    </div>
  );
}
