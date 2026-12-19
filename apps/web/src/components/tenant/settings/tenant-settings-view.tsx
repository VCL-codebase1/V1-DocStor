'use client';

import { useEffect } from 'react';
import { LockOutlined, SaveOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Card,
  Descriptions,
  Form,
  Input,
  InputNumber,
  Progress,
  Skeleton,
  Switch,
  Tag,
} from 'antd';
import type { UpdateTenantSettingsInput } from '@v1-docstor/contracts';
import { StepUpMfaModal } from '@/components/platform/step-up-modal';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState } from '@/components/shared/state-feedback';
import {
  formatBytesCompact,
  formatDateShort,
  OrgStatusTag,
} from '@/components/tenant/tenant-badges';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import { fetchTenantSettings, updateTenantSettings } from '@/lib/tenant-api-client';
import { BRAND_COLORS, UI_COLORS } from '@/theme/brand-theme';

export function TenantSettingsView() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const {
    tenantId,
    userProfileId,
    hasPermission,
    getAccessToken,
    handleApiError,
    stepUpOpen,
    setStepUpOpen,
  } = useTenantApi();

  const [form] = Form.useForm<UpdateTenantSettingsInput>();
  const canEdit = hasPermission('tenant:configure');

  const query = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'settings'],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchTenantSettings(token, tenantId!);
    },
  });

  useEffect(() => {
    if (query.data) {
      form.setFieldsValue({
        displayName: query.data.displayName,
        legalName: query.data.legalName,
        timezone: query.data.timezone,
        locale: query.data.locale,
        mfaRequired: query.data.mfaRequired,
        sessionTimeoutMinutes: query.data.sessionTimeoutMinutes,
        defaultReviewCycleDays: query.data.defaultReviewCycleDays,
        invitationExpiryHours: query.data.invitationExpiryHours,
        allowCompanyBrandingOverride: query.data.allowCompanyBrandingOverride,
        allowCompanyReviewOverride: query.data.allowCompanyReviewOverride,
      });
    }
  }, [query.data, form]);

  const mutation = useMutation({
    mutationFn: async (values: UpdateTenantSettingsInput) => {
      const token = await getAccessToken();
      return updateTenantSettings(token, tenantId!, values);
    },
    onSuccess: () => {
      message.success('Tenant settings saved and marked reviewed.');
      void queryClient.invalidateQueries({ queryKey: ['tenant', tenantId] });
      void queryClient.invalidateQueries({ queryKey: ['auth-session-context'] });
    },
    onError: (err) => handleApiError(err, 'Unable to update tenant settings.'),
  });

  if (query.isLoading) {
    return (
      <div>
        <PageHeader
          title="Tenant Settings"
          description="Review platform-controlled boundaries and manage your tenant-level configuration."
        />
        <Skeleton active paragraph={{ rows: 10 }} />
      </div>
    );
  }

  if (query.isError || !query.data) {
    return (
      <div>
        <PageHeader
          title="Tenant Settings"
          description="Review platform-controlled boundaries and manage your tenant-level configuration."
        />
        <ErrorState
          title="Unable to load tenant settings"
          description={query.error instanceof Error ? query.error.message : 'Unexpected error.'}
          onRetry={() => void query.refetch()}
        />
      </div>
    );
  }

  const settings = query.data;
  const used = Number(settings.usedBytes);
  const allocated = Number(settings.allocatedQuotaBytes);
  const percent =
    Number.isFinite(used) && Number.isFinite(allocated) && allocated > 0
      ? Math.min(100, Math.round((used / allocated) * 100))
      : 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Tenant Settings"
        description="Configure tenant identity, onboarding defaults, and session governance."
        actions={
          canEdit ? (
            <Button
              type="primary"
              icon={<SaveOutlined />}
              loading={mutation.isPending}
              onClick={() => void form.submit()}
            >
              {settings.settingsReviewedAt ? 'Save settings' : 'Save & mark reviewed'}
            </Button>
          ) : null
        }
      />

      <Card
        title={
          <span className="flex items-center gap-2">
            <LockOutlined /> Platform-controlled (read-only)
          </span>
        }
        style={{ borderColor: UI_COLORS.border }}
      >
        <Descriptions column={{ xs: 1, sm: 2, lg: 3 }} size="small" bordered>
          <Descriptions.Item label="Tenant ID">
            <code>{settings.tenantId}</code>
          </Descriptions.Item>
          <Descriptions.Item label="Tenant Slug">
            <code>{settings.slug}</code>
          </Descriptions.Item>
          <Descriptions.Item label="Status">
            <OrgStatusTag status={settings.status} />
          </Descriptions.Item>
          <Descriptions.Item label="Tenant Type">{settings.tenantType}</Descriptions.Item>
          <Descriptions.Item label="Country">{settings.countryCode}</Descriptions.Item>
          <Descriptions.Item label="Last Reviewed">
            {formatDateShort(settings.settingsReviewedAt)}
          </Descriptions.Item>
        </Descriptions>

        <div className="mt-4">
          <div className="flex items-baseline justify-between text-[13px]">
            <span className="font-medium">Allocated storage quota</span>
            <span style={{ color: UI_COLORS.textSecondary }}>
              {formatBytesCompact(settings.usedBytes)} /{' '}
              {formatBytesCompact(settings.allocatedQuotaBytes)}
            </span>
          </div>
          <Progress
            percent={percent}
            strokeColor={BRAND_COLORS.brownPrimary}
            railColor={UI_COLORS.trackBg}
            showInfo={false}
            className="mt-1.5"
          />
        </div>
      </Card>

      <Alert
        type="warning"
        showIcon
        title="System-enforced security policy"
        description="Accounts holding privileged tenant administration permissions must always authenticate with TOTP MFA (AAL2) and complete fresh step-up verification for sensitive operations, even when tenant-wide MFA is toggled off for standard members."
      />

      <Card
        title={
          <div className="flex flex-wrap items-center gap-2">
            <span>Tenant-controlled settings</span>
            {!canEdit ? <Tag>Read-only access</Tag> : null}
          </div>
        }
        style={{ borderColor: UI_COLORS.border }}
      >
        <Form
          form={form}
          layout="vertical"
          disabled={!canEdit}
          onFinish={(values) => mutation.mutate(values)}
        >
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Form.Item label="Display name" name="displayName" rules={[{ required: true, min: 2 }]}>
              <Input />
            </Form.Item>
            <Form.Item label="Legal name" name="legalName" rules={[{ required: true, min: 2 }]}>
              <Input />
            </Form.Item>
            <Form.Item label="Timezone" name="timezone" rules={[{ required: true, min: 2 }]}>
              <Input placeholder="e.g. Africa/Lagos or UTC" />
            </Form.Item>
            <Form.Item label="Locale" name="locale" rules={[{ required: true, min: 2 }]}>
              <Input placeholder="e.g. en-GB" />
            </Form.Item>
            <Form.Item
              label="Session timeout (minutes)"
              name="sessionTimeoutMinutes"
              rules={[{ required: true }]}
            >
              <InputNumber min={15} max={1440} className="w-full" />
            </Form.Item>
            <Form.Item
              label="Invitation expiry (hours)"
              name="invitationExpiryHours"
              rules={[{ required: true }]}
            >
              <InputNumber min={1} max={336} className="w-full" />
            </Form.Item>
            <Form.Item
              label="Default document review cycle (days)"
              name="defaultReviewCycleDays"
              rules={[{ required: true }]}
            >
              <InputNumber min={1} max={3650} className="w-full" />
            </Form.Item>
          </div>

          <div className="mt-2 grid grid-cols-1 gap-4 md:grid-cols-3">
            <Form.Item
              label="Require MFA for all members"
              name="mfaRequired"
              valuePropName="checked"
            >
              <Switch />
            </Form.Item>
            <Form.Item
              label="Allow company branding override"
              name="allowCompanyBrandingOverride"
              valuePropName="checked"
            >
              <Switch />
            </Form.Item>
            <Form.Item
              label="Allow company review cycle override"
              name="allowCompanyReviewOverride"
              valuePropName="checked"
            >
              <Switch />
            </Form.Item>
          </div>
        </Form>
      </Card>

      <StepUpMfaModal
        open={stepUpOpen}
        onCancel={() => setStepUpOpen(false)}
        onVerified={() => {
          setStepUpOpen(false);
          message.success('Identity verified. Please retry saving settings.');
        }}
      />
    </div>
  );
}
