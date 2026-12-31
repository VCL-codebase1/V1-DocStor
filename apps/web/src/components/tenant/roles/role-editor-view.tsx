'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { ArrowLeftOutlined, SaveOutlined } from '@ant-design/icons';
import { Alert, App, Button, Card, Form, Input, Select, Skeleton, Tag } from 'antd';
import { ROLE_SCOPE_TYPES, type RoleScopeType } from '@v1-docstor/contracts';
import { StepUpMfaModal } from '@/components/platform/step-up-modal';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState } from '@/components/shared/state-feedback';
import { PermissionMatrix } from '@/components/tenant/roles/permission-matrix';
import { OrgStatusTag } from '@/components/tenant/shared/tenant-badges';
import { AdministrationTabs } from '@/components/tenant/shared/tenant-section-tabs';
import { useRoleEditor } from '@/hooks/tenant/use-roles';
import { UI_COLORS } from '@/theme/brand-theme';

function RoleEditorContent({
  vm,
  role,
}: {
  vm: ReturnType<typeof useRoleEditor>;
  role: NonNullable<ReturnType<typeof useRoleEditor>['roleQuery']['data']>;
}) {
  const { message } = App.useApp();
  const [form] = Form.useForm<{
    name: string;
    description: string;
    allowedScopes: RoleScopeType[];
  }>();

  useEffect(() => {
    form.setFieldsValue({
      name: role.name,
      description: role.description ?? '',
      allowedScopes: role.allowedScopes,
    });
  }, [role, form]);

  const isReadOnly = !vm.canEdit;
  const readOnlyReason = role.isSystemTemplate
    ? 'System templates are protected. A workspace administrator can duplicate this role to create an editable copy.'
    : role.status !== 'active'
      ? 'This role is inactive.'
      : 'You can view this role. Editing it requires workspace role management permissions.';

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
                loading={vm.saveMutation.isPending}
                onClick={() => void form.submit()}
              >
                Save changes
              </Button>
            ) : null}
          </>
        }
      />

      <AdministrationTabs />

      {isReadOnly && vm.permissionsQuery.isSuccess ? (
        <Alert type="info" showIcon title="Read-only role" description={readOnlyReason} />
      ) : null}

      <Card title="Role metadata" style={{ borderColor: UI_COLORS.border }}>
        <Form
          form={form}
          layout="vertical"
          disabled={isReadOnly}
          onFinish={(values) => vm.saveMutation.mutate(values)}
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
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span>Compare your permissions with this role in</span>
          {vm.scopes.length > 1 ? (
            <Select
              aria-label="Permission comparison scope"
              className="w-full sm:w-72"
              options={vm.scopes}
              value={vm.activeScope.value}
              onChange={vm.setComparison}
            />
          ) : (
            <Tag>{vm.activeScope.label}</Tag>
          )}
        </div>
        {vm.permissionsQuery.isError ? (
          <ErrorState
            title="Unable to compare permissions"
            description="Try again or choose another scope."
            onRetry={() => void vm.permissionsQuery.refetch()}
          />
        ) : !vm.permissionsQuery.data ? (
          <Skeleton active />
        ) : (
          <PermissionMatrix
            permissions={vm.permissionsQuery.data}
            selectedCodes={vm.selectedCodes}
            onChange={vm.setDraftCodes}
            disabled={isReadOnly}
          />
        )}
      </Card>

      <StepUpMfaModal
        open={vm.stepUpOpen}
        onCancel={() => vm.setStepUpOpen(false)}
        onVerified={() => {
          vm.setStepUpOpen(false);
          message.success('Identity verified. Please retry saving changes.');
        }}
      />
    </div>
  );
}

export function RoleEditorView({ roleId }: { roleId: string }) {
  const vm = useRoleEditor(roleId);

  if (vm.roleQuery.isLoading) {
    return (
      <div>
        <AdministrationTabs />
        <Skeleton active paragraph={{ rows: 10 }} />
      </div>
    );
  }

  if (vm.roleQuery.isError || !vm.roleQuery.data) {
    return (
      <div>
        <AdministrationTabs />
        <ErrorState
          title="Unable to load role details"
          description={
            vm.roleQuery.error instanceof Error ? vm.roleQuery.error.message : 'Unexpected error.'
          }
          onRetry={() => {
            void vm.roleQuery.refetch();
            void vm.permissionsQuery.refetch();
          }}
        />
      </div>
    );
  }

  return <RoleEditorContent vm={vm} role={vm.roleQuery.data} />;
}
