'use client';

import Link from 'next/link';
import { MoreOutlined } from '@ant-design/icons';
import { Avatar, Menu, Progress, Select, Tooltip, type MenuProps } from 'antd';
import { NAV_GROUP_LABELS, NAV_ITEMS } from '@/components/layout/navigation';
import { BrandLogo } from '@/components/shared/brand-logo';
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
    workspaces,
    companies,
    selectedWorkspaceId,
    selectedCompanyId,
    setSelectedCompanyId,
    userProfile,
    storage,
  } = useWorkspaceScope();

  const activeWorkspace = workspaces.find((w) => w.id === selectedWorkspaceId) ?? workspaces[0];
  const storagePercent = Math.min(100, Math.round((storage.usedGb / storage.quotaGb) * 100));

  const menuItems: MenuProps['items'] = GROUP_ORDER.map((groupId) => ({
    type: 'group' as const,
    key: groupId,
    label: collapsed ? undefined : NAV_GROUP_LABELS[groupId],
    children: NAV_ITEMS.filter((item) => item.group === groupId).map((item) => ({
      key: item.key,
      icon: item.icon,
      label: <span className={item.implemented ? 'font-medium' : 'opacity-80'}>{item.label}</span>,
    })),
  }));

  return (
    <div
      className="flex h-full flex-col justify-between text-white"
      style={{
        background: `linear-gradient(180deg, ${BRAND_COLORS.brownPrimary} 0%, ${BRAND_COLORS.brownDark} 100%)`,
      }}
    >
      <div>
        <div className={collapsed ? 'flex justify-center px-2 pt-3 pb-2' : 'px-3 pt-3 pb-2'}>
          <Link href="/dashboard" aria-label="Docstor Home" className="block no-underline">
            <BrandLogo variant={collapsed ? 'compact' : 'sidebar'} />
          </Link>
        </div>

        {!collapsed ? (
          <div className="px-3 pb-1">
            <div className="rounded-xl border border-white/15 bg-black/15 p-2">
              <div className="mb-1 flex items-center gap-2">
                <Avatar
                  size={28}
                  style={{
                    backgroundColor: BRAND_COLORS.sunsetYellow,
                    color: BRAND_COLORS.sunsetYellowInk,
                    fontWeight: 700,
                    fontSize: 11,
                  }}
                >
                  {activeWorkspace?.initials ?? 'WS'}
                </Avatar>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-white">
                    {activeWorkspace?.name ?? 'Workspace'}
                  </div>
                  <div className="truncate text-[11px] text-white/70">
                    {activeWorkspace?.scopeLabel ?? 'Demo scope'}
                  </div>
                </div>
              </div>
              <Select
                size="small"
                aria-label="Company scope selector (Demo)"
                className="v1-sidebar-select w-full"
                value={selectedCompanyId}
                onChange={setSelectedCompanyId}
                options={companies.map((c) => ({ value: c.id, label: c.name }))}
              />
            </div>
          </div>
        ) : null}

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

      <div className="border-t border-white/15 px-3 py-2.5">
        {!collapsed ? (
          <div className="mb-2 rounded-lg bg-black/15 px-2.5 py-1.5">
            <div className="mb-1 flex items-center justify-between text-[11px] text-white/85">
              <span>Storage (Demo)</span>
              <span className="font-semibold">{storagePercent}%</span>
            </div>
            <Progress
              percent={storagePercent}
              showInfo={false}
              size="small"
              strokeColor={BRAND_COLORS.sunsetYellow}
              railColor="rgba(255,255,255,0.2)"
            />
            <div className="mt-1 text-[11px] text-white/70">
              {storage.usedGb} GB of {storage.quotaGb} GB used
            </div>
          </div>
        ) : null}

        <Tooltip
          title={
            collapsed ? `${userProfile.displayName} (${userProfile.accessScopeLabel})` : undefined
          }
        >
          <Link
            href="/login"
            className="flex items-center gap-2.5 rounded-lg px-1.5 py-1 text-white no-underline transition hover:bg-white/10"
          >
            <Avatar
              size={32}
              style={{
                backgroundColor: BRAND_COLORS.sunsetYellow,
                color: BRAND_COLORS.sunsetYellowInk,
                fontWeight: 700,
                fontSize: 12,
                flexShrink: 0,
              }}
            >
              {userProfile.initials}
            </Avatar>
            {!collapsed ? (
              <>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-white">
                    {userProfile.displayName}
                  </div>
                  <div className="truncate text-[11px] text-white/70">
                    {userProfile.accessScopeLabel}
                  </div>
                </div>
                <MoreOutlined className="text-white/70" />
              </>
            ) : null}
          </Link>
        </Tooltip>
      </div>
    </div>
  );
}
