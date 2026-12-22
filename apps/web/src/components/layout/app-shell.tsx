'use client';

import Link from 'next/link';
import { useEffect, type CSSProperties, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { LogoutOutlined, SafetyCertificateOutlined, SwapOutlined } from '@ant-design/icons';
import { Button, Drawer, Layout, Result, Spin } from 'antd';
import { AppHeader } from '@/components/layout/app-header';
import { findNavItemByPath } from '@/components/layout/navigation';
import { SidebarPanel } from '@/components/layout/sidebar-panel';
import { useAuthSession } from '@/hooks/use-auth-session';
import { useSidebarState, WorkspaceScopeProvider } from '@/hooks/use-sidebar-state';
import { BRAND_COLORS } from '@/theme/brand-theme';

const { Sider, Content } = Layout;

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { userContext, loading: authLoading, signOut } = useAuthSession();
  const { isDesktop, collapsed, mobileDrawerOpen, setMobileDrawerOpen, toggleSidebar, scopeValue } =
    useSidebarState();

  const activeItem = findNavItemByPath(pathname);

  const tenantRequiresMfa = Boolean(
    userContext?.activeWorkspace?.workspaceType === 'tenant' &&
    userContext.activeWorkspace.mfaRequired &&
    !userContext.mfaVerified,
  );

  useEffect(() => {
    if (userContext?.accountStatus === 'pending_activation') {
      router.replace('/auth/activate');
      return;
    }
    if (tenantRequiresMfa) {
      router.replace(`/auth/mfa/enrol?next=${encodeURIComponent(pathname || '/dashboard')}`);
    }
  }, [pathname, router, tenantRequiresMfa, userContext?.accountStatus]);

  const handleNavigate = (href: string) => {
    router.push(href);
    if (!isDesktop) {
      setMobileDrawerOpen(false);
    }
  };

  const hasTenantWorkspace = Boolean(
    userContext?.availableWorkspaces.some((w) => w.workspaceType === 'tenant'),
  );
  const isPlatformAdmin = userContext?.platformAssignment?.platformRole === 'platform_super_admin';

  if (authLoading || tenantRequiresMfa) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F8F7F4]">
        <Spin size="large" />
      </div>
    );
  }

  if (userContext && !hasTenantWorkspace) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F8F7F4] p-6">
        <Result
          status="403"
          title="Tenant workspace membership required"
          subTitle="Platform Administration authority does not automatically grant access to tenant dashboards, controlled documents, or tenant workspaces."
          extra={[
            isPlatformAdmin ? (
              <Link key="platform" href="/platform">
                <Button
                  type="primary"
                  icon={<SafetyCertificateOutlined />}
                  style={{
                    backgroundColor: BRAND_COLORS.brownPrimary,
                    borderColor: BRAND_COLORS.brownPrimary,
                  }}
                >
                  Open Platform Console
                </Button>
              </Link>
            ) : null,
            <Link key="switch" href="/auth/select-workspace">
              <Button icon={<SwapOutlined />}>Switch workspace</Button>
            </Link>,
            <Button key="logout" icon={<LogoutOutlined />} onClick={() => void signOut()}>
              Sign out
            </Button>,
          ].filter(Boolean)}
        />
      </div>
    );
  }

  return (
    <WorkspaceScopeProvider value={scopeValue}>
      <Layout style={{ minHeight: '100vh' }}>
        {isDesktop ? (
          <Sider
            collapsible
            collapsed={collapsed}
            trigger={null}
            width={248}
            collapsedWidth={76}
            data-testid="desktop-sider"
            style={{
              backgroundColor: BRAND_COLORS.brownPrimary,
              position: 'sticky',
              top: 0,
              height: '100dvh',
              overflow: 'hidden',
            }}
          >
            <SidebarPanel
              collapsed={collapsed}
              activeKey={activeItem?.key ?? ''}
              onNavigate={handleNavigate}
            />
          </Sider>
        ) : (
          <Drawer
            placement="left"
            open={mobileDrawerOpen}
            onClose={() => setMobileDrawerOpen(false)}
            size={260}
            styles={{ body: { padding: 0 }, header: { display: 'none' } }}
          >
            <SidebarPanel
              collapsed={false}
              activeKey={activeItem?.key ?? ''}
              onNavigate={handleNavigate}
            />
          </Drawer>
        )}

        <Layout>
          <AppHeader
            isDesktop={isDesktop}
            collapsed={collapsed}
            onToggleSidebar={toggleSidebar}
            activeItem={activeItem}
          />
          <Content
            className="p-4 sm:p-6"
            style={
              {
                '--workspace-inset': isDesktop ? (collapsed ? '76px' : '248px') : '0px',
              } as CSSProperties
            }
          >
            <div className="mx-auto max-w-360">{children}</div>
          </Content>
        </Layout>
      </Layout>
    </WorkspaceScopeProvider>
  );
}
