'use client';

import Link from 'next/link';
import { type ReactNode, useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  ApartmentOutlined,
  ApiOutlined,
  AuditOutlined,
  DashboardOutlined,
  LockOutlined,
  LogoutOutlined,
  MailOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  SafetyCertificateOutlined,
  SettingOutlined,
  SwapOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import {
  Avatar,
  Breadcrumb,
  Button,
  Drawer,
  Dropdown,
  Grid,
  Layout,
  Menu,
  Result,
  Spin,
  Tag,
  type MenuProps,
} from 'antd';
import { BrandLogo } from '@/components/shared/brand-logo';
import { useAuthSession } from '@/hooks/use-auth-session';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { BRAND_COLORS, UI_COLORS } from '@/theme/brand-theme';
import { webEnv } from '@/config/env';

const { Sider, Header, Content } = Layout;

interface PlatformNavItem {
  key: string;
  label: string;
  href: string;
  icon: ReactNode;
}

const PLATFORM_NAV_ITEMS: PlatformNavItem[] = [
  { key: '/platform', label: 'Overview', href: '/platform', icon: <DashboardOutlined /> },
  {
    key: '/platform/tenants',
    label: 'Tenants',
    href: '/platform/tenants',
    icon: <ApartmentOutlined />,
  },
  {
    key: '/platform/administrators',
    label: 'Platform Admins',
    href: '/platform/administrators',
    icon: <TeamOutlined />,
  },
  {
    key: '/platform/invitations',
    label: 'Invitations',
    href: '/platform/invitations',
    icon: <MailOutlined />,
  },
  {
    key: '/platform/audit',
    label: 'Audit & Events',
    href: '/platform/audit',
    icon: <AuditOutlined />,
  },
  {
    key: '/platform/security',
    label: 'Security & Sessions',
    href: '/platform/security',
    icon: <LockOutlined />,
  },
  {
    key: '/platform/settings',
    label: 'Settings',
    href: '/platform/settings',
    icon: <SettingOutlined />,
  },
];

function resolveActiveKey(pathname: string): string {
  if (pathname === '/platform') return '/platform';
  const match = PLATFORM_NAV_ITEMS.find(
    (item) => item.key !== '/platform' && pathname.startsWith(item.key),
  );
  return match?.key ?? '/platform';
}

function resolvePageLabel(pathname: string): string {
  if (pathname.startsWith('/platform/tenants/')) return 'Tenant Governance';
  return (
    PLATFORM_NAV_ITEMS.find((item) => item.key === resolveActiveKey(pathname))?.label ?? 'Overview'
  );
}

export function PlatformShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const screens = Grid.useBreakpoint();
  const isDesktop = screens.lg ?? true;

  const { userContext, loading, signOut } = useAuthSession();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [hasSession, setHasSession] = useState(false);

  const apiDocsUrl = `${webEnv.NEXT_PUBLIC_API_URL.replace(/\/api\/v1\/?$/, '')}/api/docs`;

  useEffect(() => {
    let cancelled = false;
    async function verifySessionPresence() {
      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        if (!cancelled) {
          setSessionChecked(true);
          setHasSession(false);
        }
        return;
      }
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!cancelled) {
        setHasSession(Boolean(session));
        setSessionChecked(true);
        if (!session) {
          router.replace(`/login?next=${encodeURIComponent(pathname || '/platform')}`);
        }
      }
    }
    void verifySessionPresence();
    return () => {
      cancelled = true;
    };
  }, [pathname, router]);

  useEffect(() => {
    if (!userContext) return;
    if (userContext.accountStatus === 'pending_activation') {
      router.replace('/auth/activate');
      return;
    }
    if (!userContext.mfaVerified) {
      router.replace(`/auth/mfa/verify?next=${encodeURIComponent(pathname || '/platform')}`);
    }
  }, [pathname, router, userContext]);

  if (!sessionChecked || loading || (!hasSession && !userContext)) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F8F7F4]">
        <Spin size="large" />
      </div>
    );
  }

  const isAuthorizedPlatformAdmin =
    userContext?.accountStatus === 'active' &&
    userContext.mfaVerified &&
    userContext.platformAssignment?.status === 'active' &&
    userContext.platformAssignment.platformRole === 'platform_super_admin';

  if (userContext && !userContext.mfaVerified) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F8F7F4]">
        <Spin size="large" />
      </div>
    );
  }

  if (!isAuthorizedPlatformAdmin) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F8F7F4] p-6">
        <Result
          status="403"
          title="Platform Operations Console restricted"
          subTitle="Access to platform administration requires an active Platform Super Administrator assignment and verified TOTP MFA assurance."
          extra={[
            <Link key="switch" href="/auth/select-workspace">
              <Button type="primary" style={{ backgroundColor: BRAND_COLORS.brownPrimary }}>
                Select workspace
              </Button>
            </Link>,
            <Button key="logout" onClick={() => void signOut()}>
              Sign out
            </Button>,
          ]}
        />
      </div>
    );
  }

  const activeKey = resolveActiveKey(pathname);
  const pageLabel = resolvePageLabel(pathname);

  const initials =
    userContext.displayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || 'PA';

  const menuItems: MenuProps['items'] = PLATFORM_NAV_ITEMS.map((item) => ({
    key: item.key,
    icon: item.icon,
    label: item.label,
    onClick: () => {
      router.push(item.href);
      if (!isDesktop) setMobileOpen(false);
    },
  }));

  const userDropdownItems: MenuProps['items'] = [
    ...(userContext.availableWorkspaces.some((w) => w.workspaceType === 'tenant')
      ? [
          {
            key: 'switch',
            icon: <SwapOutlined />,
            label: <Link href="/auth/select-workspace">Switch workspace</Link>,
          },
        ]
      : []),
    {
      key: 'mfa',
      icon: <SafetyCertificateOutlined />,
      label: <Link href="/auth/mfa/enrol">Security &amp; MFA</Link>,
    },
    { type: 'divider' as const },
    {
      key: 'logout',
      icon: <LogoutOutlined />,
      danger: true,
      label: 'Sign out',
      onClick: () => void signOut(),
    },
  ];

  const renderSidebarContent = (isCompact: boolean) => (
    <div
      className="flex h-full flex-col justify-between select-none"
      style={{
        background: `linear-gradient(180deg, ${BRAND_COLORS.brownPrimary} 0%, ${BRAND_COLORS.brownDark} 100%)`,
      }}
    >
      <div className="flex flex-1 flex-col overflow-hidden">
        <div className={`px-4 pt-4 pb-3 ${isCompact ? 'flex justify-center px-2' : ''}`}>
          <BrandLogo variant={isCompact ? 'compact' : 'sidebar'} />
        </div>

        {!isCompact ? (
          <div className="mx-3 mb-3 rounded-lg bg-white/10 px-3 py-2 text-white">
            <div className="text-[11px] font-semibold tracking-wider text-[#F5ECD9] uppercase">
              Platform Governance
            </div>
            <div className="mt-0.5 truncate text-[13px] font-medium text-white">
              Multi-Tenant Operations
            </div>
          </div>
        ) : null}

        <div className="flex-1 overflow-y-auto px-2 py-1">
          <Menu
            mode="inline"
            selectedKeys={[activeKey]}
            items={menuItems}
            inlineCollapsed={isCompact}
            className="v1-platform-menu border-none bg-transparent"
            style={{ backgroundColor: 'transparent', color: '#FDF8EE' }}
          />
        </div>
      </div>

      <div className="border-t border-white/15 p-3">
        <Dropdown menu={{ items: userDropdownItems }} trigger={['click']} placement="topRight">
          <button
            type="button"
            className={`flex w-full cursor-pointer items-center gap-2.5 rounded-lg p-1.5 text-left transition-colors hover:bg-white/10 ${
              isCompact ? 'justify-center' : ''
            }`}
          >
            <Avatar
              size={34}
              style={{
                backgroundColor: BRAND_COLORS.sunsetYellow,
                color: BRAND_COLORS.sunsetYellowInk,
                fontWeight: 700,
              }}
            >
              {initials}
            </Avatar>
            {!isCompact ? (
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-semibold text-white">
                  {userContext.displayName}
                </div>
                <div className="truncate text-[11px] text-[#F5ECD9]/85">Platform Super Admin</div>
              </div>
            ) : null}
          </button>
        </Dropdown>
      </div>
    </div>
  );

  return (
    <Layout style={{ minHeight: '100vh', backgroundColor: UI_COLORS.background }}>
      <style jsx global>{`
        .v1-platform-menu .ant-menu-item {
          color: rgba(255, 255, 255, 0.88) !important;
          border-radius: 8px !important;
          height: 38px !important;
          line-height: 38px !important;
          font-size: 13px !important;
          font-weight: 500 !important;
          margin-bottom: 4px !important;
        }
        .v1-platform-menu .ant-menu-item:hover {
          background-color: rgba(255, 255, 255, 0.12) !important;
          color: #ffffff !important;
        }
        .v1-platform-menu .ant-menu-item-selected {
          background-color: ${BRAND_COLORS.sunsetYellow} !important;
          color: ${BRAND_COLORS.sunsetYellowInk} !important;
          font-weight: 600 !important;
        }
      `}</style>

      {isDesktop ? (
        <Sider
          collapsible
          collapsed={collapsed}
          trigger={null}
          width={248}
          collapsedWidth={76}
          style={{
            position: 'sticky',
            top: 0,
            height: '100vh',
            background: BRAND_COLORS.brownPrimary,
          }}
        >
          {renderSidebarContent(collapsed)}
        </Sider>
      ) : (
        <Drawer
          open={mobileOpen}
          placement="left"
          onClose={() => setMobileOpen(false)}
          size={248}
          styles={{ body: { padding: 0 } }}
          closable={false}
        >
          {renderSidebarContent(false)}
        </Drawer>
      )}

      <Layout style={{ backgroundColor: UI_COLORS.background }}>
        <Header
          style={{
            backgroundColor: UI_COLORS.surface,
            borderBottom: `1px solid ${UI_COLORS.border}`,
            padding: '0 20px',
            height: 60,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            position: 'sticky',
            top: 0,
            zIndex: 20,
          }}
        >
          <div className="flex items-center gap-3">
            <Button
              type="text"
              aria-label="Toggle platform navigation"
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
              onClick={() => (isDesktop ? setCollapsed((prev) => !prev) : setMobileOpen(true))}
            />
            <Breadcrumb
              items={[
                { title: <Link href="/platform">Platform Console</Link> },
                ...(activeKey !== '/platform' ? [{ title: pageLabel }] : []),
              ]}
            />
          </div>

          <div className="flex items-center gap-2.5">
            <Tag
              className="hidden sm:inline-flex"
              style={{
                backgroundColor: BRAND_COLORS.sunsetYellowSoft,
                color: BRAND_COLORS.sunsetYellowInk,
                borderColor: BRAND_COLORS.sunsetYellow,
                marginInlineEnd: 0,
              }}
            >
              MFA AAL2 Verified
            </Tag>
            <a href={apiDocsUrl} target="_blank" rel="noreferrer">
              <Button icon={<ApiOutlined />} size="middle">
                <span className="hidden sm:inline">API Docs</span>
              </Button>
            </a>
            <Button icon={<LogoutOutlined />} size="middle" onClick={() => void signOut()}>
              <span className="hidden md:inline">Sign out</span>
            </Button>
          </div>
        </Header>

        <Content className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6">{children}</Content>
      </Layout>
    </Layout>
  );
}
