'use client';

import Link from 'next/link';
import { NotificationBell } from '@/components/notifications/notification-bell';
import { AskDocstorButton } from '@/components/ai/ask-docstor-drawer';
import { GlobalSearch } from './global-search';
import {
  BellOutlined,
  HomeOutlined,
  LogoutOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  QuestionCircleOutlined,
  SafetyCertificateOutlined,
  SwapOutlined,
} from '@ant-design/icons';
import {
  Avatar,
  Badge,
  Breadcrumb,
  Button,
  Dropdown,
  Layout,
  Popover,
  Space,
  Tag,
  type MenuProps,
} from 'antd';

import { NAV_GROUP_LABELS, type NavItemWithMeta } from '@/components/layout/navigation';
import { useAuthSession } from '@/hooks/use-auth-session';
import { useWorkspaceScope } from '@/hooks/use-sidebar-state';
import { BRAND_COLORS, UI_COLORS } from '@/theme/brand-theme';

const { Header } = Layout;

interface AppHeaderProps {
  isDesktop: boolean;
  collapsed: boolean;
  onToggleSidebar: () => void;
  activeItem?: NavItemWithMeta;
}

export function AppHeader({ isDesktop, collapsed, onToggleSidebar, activeItem }: AppHeaderProps) {
  const { isDemoTenant, userProfile } = useWorkspaceScope();
  const { userContext, signOut } = useAuthSession();

  const displayName = userContext?.displayName ?? userProfile.displayName;
  const scopeSubtitle =
    userContext?.activeWorkspace?.tenantName ??
    (userContext?.email ? userContext.email : userProfile.accessScopeLabel);
  const avatarInitials =
    displayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || userProfile.initials;

  const profileMenuItems: MenuProps['items'] = [
    {
      key: 'status',
      disabled: true,
      label: (
        <div className="py-1">
          <div className="font-semibold text-[#29251F]">{displayName}</div>
          <div className="text-xs text-[#5F5F5F]">{scopeSubtitle}</div>
        </div>
      ),
    },
    { type: 'divider' },
    {
      key: 'notifications',
      icon: <BellOutlined />,
      label: <Link href="/notifications">Notifications</Link>,
    },
    {
      key: 'switch-workspace',
      icon: <SwapOutlined />,
      label: <Link href="/auth/select-workspace">Switch workspace</Link>,
    },
    {
      key: 'mfa-setup',
      icon: <SafetyCertificateOutlined />,
      label: <Link href="/auth/mfa/enrol">Security &amp; MFA</Link>,
    },
    ...(userContext?.platformAssignment?.platformRole === 'platform_super_admin'
      ? [
          {
            key: 'platform-console',
            icon: <SafetyCertificateOutlined />,
            label: <Link href="/platform">Platform Console</Link>,
          },
        ]
      : []),
    { type: 'divider' },
    {
      key: 'sign-out',
      icon: <LogoutOutlined />,
      danger: true,
      label: 'Sign out',
      onClick: () => void signOut(),
    },
  ];

  return (
    <Header
      style={{
        borderBottom: `1px solid ${UI_COLORS.border}`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        paddingInline: 16,
        position: 'sticky',
        top: 0,
        zIndex: 20,
      }}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <Button
          type="text"
          aria-label={isDesktop ? 'Toggle sidebar' : 'Open navigation menu'}
          data-testid="sidebar-toggle"
          icon={
            isDesktop ? (
              collapsed ? (
                <MenuUnfoldOutlined />
              ) : (
                <MenuFoldOutlined />
              )
            ) : (
              <MenuUnfoldOutlined />
            )
          }
          onClick={onToggleSidebar}
        />

        <Breadcrumb
          className="min-w-0 truncate"
          items={[
            {
              title: (
                <Link href="/dashboard" aria-label="Home">
                  <HomeOutlined />
                </Link>
              ),
            },
            ...(activeItem
              ? [{ title: NAV_GROUP_LABELS[activeItem.group] }, { title: activeItem.label }]
              : [{ title: 'Overview' }]),
          ]}
        />
      </div>

      <Space size="small" wrap={false}>
        {!isDemoTenant && userContext?.activeWorkspace?.workspaceType === 'tenant' && (
          <>
            <GlobalSearch key={`global-search-${userContext.activeWorkspace.tenantId}`} />
            <AskDocstorButton key={`ask-docstor-${userContext.activeWorkspace.tenantId}`} />
          </>
        )}
        {isDemoTenant ? (
          <Tag
            className="hidden sm:inline-block"
            style={{
              backgroundColor: BRAND_COLORS.sunsetYellowSoft,
              color: BRAND_COLORS.sunsetYellowInk,
              borderColor: BRAND_COLORS.sunsetYellow,
              marginInlineEnd: 0,
            }}
          >
            Demo Mode
          </Tag>
        ) : null}

        <Popover
          placement="bottomRight"
          title="Help & Documentation"
          content={
            <div className="max-w-xs text-xs text-[#5F5F5F]">
              Interactive support is not yet connected. Contact your organisation administrator for
              workspace assistance.
            </div>
          }
          trigger="click"
        >
          <Button type="text" aria-label="Help information" icon={<QuestionCircleOutlined />} />
        </Popover>

        {!isDemoTenant ? (
          <NotificationBell />
        ) : (
          <Popover
            placement="bottomRight"
            title={isDemoTenant ? 'Notifications (Demo)' : 'Notifications'}
            content={
              <div className="max-w-xs text-xs text-[#5F5F5F]">
                Live approval and review notifications will connect once workflow and email services
                are provisioned.
              </div>
            }
            trigger="click"
          >
            <Button type="text" aria-label="Notifications preview">
              {isDemoTenant ? (
                <Badge dot color={BRAND_COLORS.sunsetYellow}>
                  <BellOutlined />
                </Badge>
              ) : (
                <BellOutlined />
              )}
            </Button>
          </Popover>
        )}

        <Dropdown menu={{ items: profileMenuItems }} trigger={['click']} placement="bottomRight">
          <Button type="text" aria-label="User profile menu" className="px-1.5">
            <Avatar
              size={30}
              style={{
                backgroundColor: BRAND_COLORS.sunsetYellowSoft,
                color: BRAND_COLORS.brownPrimary,
                fontWeight: 700,
                fontSize: 12,
              }}
            >
              {avatarInitials}
            </Avatar>
          </Button>
        </Dropdown>
      </Space>
    </Header>
  );
}
