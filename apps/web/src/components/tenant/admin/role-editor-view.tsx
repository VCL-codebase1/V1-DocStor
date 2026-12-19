'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeftOutlined, SaveOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Card, Form, Input, Select, Skeleton, Tag } from 'antd';
import { ROLE_SCOPE_TYPES, type RoleScopeType } from '@v1-docstor/contracts';
import { StepUpMfaModal } from '@/components/platform/step-up-modal';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState } from '@/components/shared/state-feedback';
import { PermissionMatrix } from '@/components/tenant/admin/permission-matrix';
import { OrgStatusTag } from '@/components/tenant/tenant-badges';
import { AdministrationTabs } from '@/components/tenant/tenant-section-tabs';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import { fetchPermissionsCatalogue, fetchRoleDetail, updateRole } from '@/lib/tenant-api-client';
import { UI_COLORS } from '@/theme/brand-theme';

export function RoleEditorView({ roleId }: { roleId: string }) {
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

  const [form] = Form.useForm<{
    name: string;
    description: string;
    allowedScopes: RoleScopeType[];
  }>();
  const [draftCodes, setDraftCodes] = useState<string[] | null>(null);

  const roleQuery = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'role-detail', roleId],
    enabled: Boolean(tenantId && roleId),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchRoleDetail(token, tenantId!, roleId);
    },
  });

  const permissionsQuery = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'permissions-catalogue'],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchPermissionsCatalogue(token, tenantId!);
    },
  });

  useEffect(() => {
    if (roleQuery.data) {
      form.setFieldsValue({
        name: roleQuery.data.name,
        description: roleQuery.data.description ?? '',
        allowedScopes: roleQuery.data.allowedScopes,
      });
    }
  }, [roleQuery.data, form]);

  const selectedCodes = draftCodes ?? roleQuery.data?.permissionCodes ?? [];

  const canEdit = hasPermission('rbac:role_update', 'rbac:manage');

  const saveMutation = useMutation({
    mutationFn: async (values: {
      name: string;
      description: string;
      allowedScopes: RoleScopeType[];
    }) => {
      const token = await getAccessToken();
      return updateRole(token, tenantId!, roleId, {
        name: values.name,
        description: values.description || null,
        allowedScopes: values.allowedScopes,
        permissionCodes: selectedCodes,
      });
    },
    onSuccess: () => {
      message.success('Role updated.');
      setDraftCodes(null);
      void queryClient.invalidateQueries({ queryKey: ['tenant', tenantId] });
      void queryClient.invalidateQueries({ queryKey: ['auth-session-context'] });
    },
    onError: (err) => handleApiError(err, 'Unable to update role.'),
  });

  if (roleQuery.isLoading || permissionsQuery.isLoading) {
    return (
      <div>
        <AdministrationTabs />
        <Skeleton active paragraph={{ rows: 10 }} />
      </div>
    );
  }

  if (roleQuery.isError || !roleQuery.data || permissionsQuery.isError || !permissionsQuery.data) {
    return (
      <div>
        <AdministrationTabs />
        <ErrorState
          title="Unable to load role details"
          description={
            roleQuery.error instanceof Error ? roleQuery.error.message : 'Unexpected error.'
          }
          onRetry={() => {
            void roleQuery.refetch();
            void permissionsQuery.refetch();
          }}
        />
      </div>
    );
  }

  const role = roleQuery.data;
  const isReadOnly = !canEdit || role.isSystemTemplate || role.status !== 'active';

  return (
    <div className="space-y-4">
      <PageHeader
        title={role.name}
        description={`Role code: ${role.code} · ${role.activeAssignmentCount} active assignment${role.activeAssignmentCount === 1 ? '' : 's'}`}
        actions={
          <>
            <Link href="/administration/roles">
              <Button icon={<ArrowLeftOutlined />}>Back to roles</Button>
            </Link>
            {role.isSystemTemplate ? <Tag color="gold">System template</Tag> : null}
            <OrgStatusTag status={role.status} />
            {!isReadOnly ? (
              <Button
                type="primary"
                icon={<SaveOutlined />}
                loading={saveMutation.isPending}
                onClick={() => void form.submit()}
              >
                Save changes
              </Button>
            ) : null}
          </>
        }
      />

      <AdministrationTabs />

      {role.isSystemTemplate ? (
        <Alert
          type="info"
          showIcon
          title="Protected system role template"
          description="System templates cannot be modified directly. Duplicate this role from the Roles directory to create an editable custom copy."
        />
      ) : null}

      <Card title="Role metadata" style={{ borderColor: UI_COLORS.border }}>
        <Form
          form={form}
          layout="vertical"
          disabled={isReadOnly}
          onFinish={(values) => saveMutation.mutate(values)}
        >
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Form.Item label="Role name" name="name" rules={[{ required: true, min: 2 }]}>
              <Input />
            </Form.Item>
            <Form.Item
              label="Allowed scopes"
              name="allowedScopes"
              rules={[{ required: true, message: 'Select at least one allowed scope.' }]}
            >
              <Select
                mode="multiple"
                options={ROLE_SCOPE_TYPES.map((s) => ({ value: s, label: s }))}
              />
            </Form.Item>
          </div>
          <Form.Item label="Description" name="description">
            <Input.TextArea rows={2} maxLength={500} />
          </Form.Item>
        </Form>
      </Card>

      <Card title="Permission matrix" style={{ borderColor: UI_COLORS.border }}>
        <PermissionMatrix
          permissions={permissionsQuery.data}
          selectedCodes={selectedCodes}
          onChange={setDraftCodes}
          disabled={isReadOnly}
        />
      </Card>

      <StepUpMfaModal
        open={stepUpOpen}
        onCancel={() => setStepUpOpen(false)}
        onVerified={() => {
          setStepUpOpen(false);
          message.success('Identity verified. Please retry saving changes.');
        }}
      />
    </div>
  );
}
