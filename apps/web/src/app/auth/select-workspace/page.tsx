'use client';

import { Suspense } from 'react';
import { ApartmentOutlined, BankOutlined, SafetyCertificateOutlined } from '@ant-design/icons';
import { Alert, Button, Card, Empty, Spin, Tag } from 'antd';
import { AuthFlowShell } from '@/components/auth/auth-flow-shell';
import { useSelectWorkspace } from '@/hooks/use-select-workspace';
import { BRAND_COLORS } from '@/theme/brand-theme';

function SelectWorkspaceContent() {
  const { loading, selecting, context, errorMessage, chooseWorkspace } = useSelectWorkspace();

  if (loading) {
    return (
      <div className="flex justify-center py-8">
        <Spin size="large" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {errorMessage ? <Alert type="error" showIcon title={errorMessage} /> : null}

      {context && context.availableWorkspaces.length === 0 ? (
        <Empty description="No active workspaces or platform roles are currently assigned to your account." />
      ) : (
        <div className="space-y-3">
          {context?.availableWorkspaces.map((ws) => {
            const key = ws.workspaceType === 'platform' ? 'platform' : (ws.tenantId ?? 'tenant');
            const isPlatform = ws.workspaceType === 'platform';

            return (
              <Card
                key={key}
                size="small"
                className="border-[#E8E4DD]"
                styles={{ body: { padding: 16 } }}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      {isPlatform ? (
                        <SafetyCertificateOutlined style={{ color: BRAND_COLORS.brownPrimary }} />
                      ) : (
                        <BankOutlined style={{ color: BRAND_COLORS.brownPrimary }} />
                      )}
                      <span className="truncate text-[14.5px] font-semibold text-[#29251F]">
                        {ws.tenantName}
                      </span>
                      <Tag
                        style={{
                          backgroundColor: isPlatform ? BRAND_COLORS.sunsetYellowSoft : '#F3F1EC',
                          color: isPlatform ? BRAND_COLORS.sunsetYellowInk : '#5F5F5F',
                          borderColor: isPlatform ? BRAND_COLORS.sunsetYellow : '#E8E4DD',
                        }}
                      >
                        {isPlatform ? 'Platform Console' : 'Tenant Workspace'}
                      </Tag>
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-[12px] text-[#5F5F5F]">
                      <ApartmentOutlined />
                      <span>
                        {isPlatform
                          ? 'Tenant provisioning & platform governance (no tenant document access)'
                          : ws.roles.length > 0
                            ? ws.roles.map((r) => r.roleName).join(', ')
                            : 'Active workspace membership'}
                      </span>
                    </div>
                  </div>
                  <Button
                    type="primary"
                    loading={selecting === key}
                    disabled={selecting !== null}
                    onClick={() => void chooseWorkspace(ws.workspaceType, ws.tenantId)}
                    style={{
                      backgroundColor: BRAND_COLORS.brownPrimary,
                      borderColor: BRAND_COLORS.brownPrimary,
                    }}
                  >
                    Enter
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function SelectWorkspacePage() {
  return (
    <AuthFlowShell
      title="Select your workspace"
      subtitle="Choose an authorised tenant workspace or the Platform Operations Console."
      maxWidth={540}
    >
      <Suspense
        fallback={
          <div className="flex justify-center py-8">
            <Spin size="large" />
          </div>
        }
      >
        <SelectWorkspaceContent />
      </Suspense>
    </AuthFlowShell>
  );
}
