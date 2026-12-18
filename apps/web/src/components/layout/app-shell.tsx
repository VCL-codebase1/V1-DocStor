'use client';

import { useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BellOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  UserOutlined,
} from '@ant-design/icons';
import {
  Avatar,
  Badge,
  Breadcrumb,
  Button,
  Drawer,
  Dropdown,
  Grid,
  Layout,
  Menu,
  Popover,
  Select,
  Space,
  Tag,
  Typography,
  type MenuProps,
} from 'antd';
import { DEMO_COMPANIES, DEMO_TENANTS } from '@/lib/demo-data';
import { BRAND_COLORS, UI_COLORS } from '@/theme/brand-theme';
import { findNavItemByPath, NAV_GROUP_LABELS, NAV_ITEMS } from '@/components/layout/navigation';
import type { NavGroupId } from '@/types/navigation';

const { Header, Sider, Content } = Layout;

interface AppShellProps {
  children: ReactNode;
}

const GROUP_ORDER: NavGroupId[] = ['workspace', 'governance', 'administration'];

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const screens = Grid.useBreakpoint();
  const isDesktop = screens.lg ?? true;

  const [collapsed, setCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [selectedTenant, setSelectedTenant] = useState(DEMO_TENANTS[0]?.id ?? 'vcgl-group');
  const [selectedCompany, setSelectedCompany] = useState(DEMO_COMPANIES[0]?.id ?? 'all');

  const activeItem = findNavItemByPath(pathname);

  const menuItems: MenuProps['items'] = useMemo(() => {
    return GROUP_ORDER.map((groupId) => ({
      type: 'group' as const,
      key: groupId,
      label: collapsed && isDesktop ? undefined : NAV_GROUP_LABELS[groupId],
      children: NAV_ITEMS.filter((item) => item.group === groupId).map((item) => ({
        key: item.key,
        icon: item.icon,
        label: (
          <div className="flex items-center justify-between gap-2">
            <span className="truncate">{item.label}</span>
            {!item.implemented && !(collapsed && isDesktop) ? (
              <Tag
                style={{
                  marginInlineEnd: 0,
                  fontSize: 10,
                  lineHeight: '16px',
                  padding: '0 6px',
                  backgroundColor: BRAND_COLORS.sunsetYellowSoft,
                  color: BRAND_COLORS.sunsetYellowInk,
                  borderColor: BRAND_COLORS.sunsetYellowSecondary,
                }}
              >
                Soon
              </Tag>
            ) : null}
          </div>
        ),
      })),
    }));
  }, [collapsed, isDesktop]);

  const handleMenuClick: MenuProps['onClick'] = ({ key }) => {
    router.push(key);
    if (!isDesktop) {
      setMobileDrawerOpen(false);
    }
  };

  const profileMenuItems: MenuProps['items'] = [
    {
      key: 'auth-status',
      disabled: true,
      label: (
        <div className="py-1">
          <div className="font-medium text-[#1F2937]">Demo Preview User</div>
          <div className="text-xs text-[#5F5F5F]">Authentication not yet configured</div>
        </div>
      ),
    },
    { type: 'divider' },
    {
      key: 'login-preview',
      label: <Link href="/login">View Sign-In Preview</Link>,
    },
  ];

  const brandHeader = (isCompact: boolean) => (
    <div className="flex h-16 items-center border-b px-4" style={{ borderColor: UI_COLORS.border }}>
      <Link href="/dashboard" className="block w-full no-underline">
        {isCompact ? (
          <div
            className="text-center text-sm font-bold tracking-tight"
            style={{ color: BRAND_COLORS.brownPrimary }}
          >
            V1
          </div>
        ) : (
          <div>
            <div
              className="text-base font-bold tracking-tight"
              style={{ color: BRAND_COLORS.brownPrimary }}
            >
              V1-DocStor
            </div>
            <div className="text-[11px] leading-tight" style={{ color: BRAND_COLORS.greyNeutral }}>
              Store. Control. Secure.
            </div>
          </div>
        )}
      </Link>
    </div>
  );

  const sidebarMenu = (
    <Menu
      mode="inline"
      selectedKeys={activeItem ? [activeItem.key] : []}
      items={menuItems}
      onClick={handleMenuClick}
      style={{ borderInlineEnd: 0, paddingBlock: 8 }}
    />
  );

  return (
    <Layout style={{ minHeight: '100vh' }}>
      {isDesktop ? (
        <Sider
          collapsible
          collapsed={collapsed}
          trigger={null}
          width={260}
          collapsedWidth={76}
          data-testid="desktop-sider"
          style={{
            borderInlineEnd: `1px solid ${UI_COLORS.border}`,
            position: 'sticky',
            top: 0,
            height: '100vh',
            overflowY: 'auto',
          }}
        >
          {brandHeader(collapsed)}
          {sidebarMenu}
        </Sider>
      ) : (
        <Drawer
          placement="left"
          open={mobileDrawerOpen}
          onClose={() => setMobileDrawerOpen(false)}
          size="default"
          styles={{ body: { padding: 0 }, header: { display: 'none' } }}
        >
          {brandHeader(false)}
          {sidebarMenu}
        </Drawer>
      )}

      <Layout>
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
          <div className="flex min-w-0 items-center gap-3">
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
              onClick={() => {
                if (isDesktop) {
                  setCollapsed((prev) => !prev);
                } else {
                  setMobileDrawerOpen(true);
                }
              }}
            />

            <div className="min-w-0">
              {activeItem ? (
                <Breadcrumb
                  items={[
                    { title: NAV_GROUP_LABELS[activeItem.group] },
                    { title: activeItem.label },
                  ]}
                />
              ) : (
                <Typography.Text strong>V1-DocStor</Typography.Text>
              )}
            </div>

            <Tag
              className="hidden sm:inline-block"
              style={{
                backgroundColor: BRAND_COLORS.sunsetYellowSoft,
                color: BRAND_COLORS.sunsetYellowInk,
                borderColor: BRAND_COLORS.sunsetYellowSecondary,
                marginInlineEnd: 0,
              }}
            >
              Demo Mode
            </Tag>
          </div>

          <Space size="small" wrap={false}>
            <div className="hidden md:flex items-center gap-2">
              <Select
                aria-label="Workspace tenant selector (Demo)"
                size="small"
                value={selectedTenant}
                onChange={setSelectedTenant}
                style={{ width: 170 }}
                options={DEMO_TENANTS.map((t) => ({ value: t.id, label: t.name }))}
              />
              <Select
                aria-label="Company selector (Demo)"
                size="small"
                value={selectedCompany}
                onChange={setSelectedCompany}
                style={{ width: 185 }}
                options={DEMO_COMPANIES.map((c) => ({ value: c.id, label: c.name }))}
              />
            </div>

            <Popover
              placement="bottomRight"
              title="Notifications (Demonstration)"
              content={
                <div className="max-w-xs text-xs text-[#5F5F5F]">
                  Live notifications and review alerts are not yet connected. This indicator
                  represents the planned notification centre.
                </div>
              }
              trigger="click"
            >
              <Button type="text" aria-label="Notifications preview">
                <Badge dot color={BRAND_COLORS.sunsetYellowSecondary}>
                  <BellOutlined style={{ fontSize: 16, color: BRAND_COLORS.greyNeutral }} />
                </Badge>
              </Button>
            </Popover>

            <Dropdown
              menu={{ items: profileMenuItems }}
              trigger={['click']}
              placement="bottomRight"
            >
              <Button type="text" className="flex items-center gap-2 px-2">
                <Avatar
                  size="small"
                  icon={<UserOutlined />}
                  style={{ backgroundColor: BRAND_COLORS.brownPrimary }}
                />
                <span className="hidden lg:inline text-sm text-[#1F2937]">Demo Preview</span>
              </Button>
            </Dropdown>
          </Space>
        </Header>

        <Content className="p-4 sm:p-6">
          <div className="mx-auto max-w-[1440px]">{children}</div>
        </Content>
      </Layout>
    </Layout>
  );
}
