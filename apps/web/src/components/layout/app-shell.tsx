'use client';

import type { ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Drawer, Layout } from 'antd';
import { AppHeader } from '@/components/layout/app-header';
import { findNavItemByPath } from '@/components/layout/navigation';
import { SidebarPanel } from '@/components/layout/sidebar-panel';
import { useSidebarState, WorkspaceScopeProvider } from '@/hooks/use-sidebar-state';
import { BRAND_COLORS } from '@/theme/brand-theme';

const { Sider, Content } = Layout;

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { isDesktop, collapsed, mobileDrawerOpen, setMobileDrawerOpen, toggleSidebar, scopeValue } =
    useSidebarState();

  const activeItem = findNavItemByPath(pathname);

  const handleNavigate = (href: string) => {
    router.push(href);
    if (!isDesktop) {
      setMobileDrawerOpen(false);
    }
  };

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
          <Content className="p-4 sm:p-6">
            <div className="mx-auto max-w-360">{children}</div>
          </Content>
        </Layout>
      </Layout>
    </WorkspaceScopeProvider>
  );
}
