'use client';
import { useState } from 'react';
import { Alert, Form, Input, InputNumber, Modal, Select, Switch } from 'antd';
import {
  getAuthorityTier,
  type ApprovalAuthority,
  type AuthorityInput,
} from '@v1-docstor/contracts';
import { useApprovalChange } from '@/hooks/documents/use-approvals';
import { AUTHORITY_TIER_OPTIONS, ScopeFields, named, type Options } from './approval-editor-fields';

export function AuthorityEditor(props: Options & { initial: ApprovalAuthority | null }) {
  const { initial, settings, close } = props;
  const [form] = Form.useForm<AuthorityInput>();
  const [customMode, setCustomMode] = useState(() =>
    Boolean(initial && !getAuthorityTier(initial.level)),
  );
  const level = Form.useWatch('level', form) ?? initial?.level ?? 40;
  const company = Form.useWatch('companyId', form);
  const exec = level === 100;
  const activeTier = customMode ? undefined : getAuthorityTier(level);
  const change = useApprovalChange();
  return (
    <Modal
      open
      title={initial ? 'Manage authority' : 'Appoint authority'}
      mask={{ closable: false }}
      keyboard={false}
      closable={false}
      onCancel={close}
      onOk={() => form.submit()}
      confirmLoading={change.isPending}
      okText="Save appointment"
    >
      <Form
        layout="vertical"
        form={form}
        initialValues={initial ?? { active: true, level: 40, oversight: false, canPublish: true }}
        onFinish={(v) => {
          change.mutate(
            {
              action: 'authorities',
              data: {
                membershipId: v.membershipId,
                level: v.level,
                active: v.active,
                canPublish: exec || Boolean(v.canPublish),
                oversight: exec && Boolean(v.oversight),
                companyId: exec ? null : (v.companyId ?? null),
                departmentId: exec ? null : (v.departmentId ?? null),
                categoryId: exec ? null : (v.categoryId ?? null),
                reason: v.reason,
              },
            },
            { onSuccess: close },
          );
        }}
      >
        <Form.Item name="membershipId" label="Employee" rules={[{ required: true }]}>
          <Select
            showSearch={{ optionFilterProp: 'label' }}
            disabled={!!initial}
            options={named(
              settings.members.filter(
                (m) =>
                  !props.settings.authorities.some((a) => a.membershipId === m.id) ||
                  m.id === initial?.membershipId,
              ),
            )}
          />
        </Form.Item>
        <Form.Item
          label="Authority tier"
          extra={
            activeTier?.summary ??
            'Enter a custom seniority rank from 1 to 99 to place someone between standard tiers.'
          }
        >
          <Select
            value={customMode ? 'custom' : String(level)}
            options={AUTHORITY_TIER_OPTIONS}
            onChange={(value) => {
              if (value === 'custom') {
                setCustomMode(true);
                if (level === 100) form.setFieldsValue({ level: 50, oversight: false });
                return;
              }
              const tier = getAuthorityTier(Number(value));
              if (!tier) return;
              setCustomMode(false);
              form.setFieldsValue({
                level: tier.level,
                canPublish: tier.defaultCanPublish,
                ...(tier.level < 100 ? { oversight: false } : {}),
              });
            }}
          />
        </Form.Item>
        <Form.Item
          name="level"
          label="Custom level (1–99)"
          hidden={!customMode}
          rules={[{ required: true, type: 'integer', min: 1, max: 100 }]}
        >
          <InputNumber min={1} max={99} />
        </Form.Item>
        {exec ? (
          <>
            <Alert
              showIcon
              className="mb-3"
              type="warning"
              title="Workspace Executive"
              description="Applies to all current and future companies and categories. Publication still requires scoped approval permission and sufficient clearance."
            />
            <Form.Item label="Executive oversight" name="oversight" valuePropName="checked">
              <Switch />
            </Form.Item>
          </>
        ) : (
          <>
            <ScopeFields
              options={props}
              onCompanyChange={() => form.setFieldValue('departmentId', undefined)}
            />
            <Form.Item name="departmentId" label={company ? 'Department' : 'Group department'}>
              <Select
                allowClear
                placeholder="No department restriction"
                options={named(props.departments.filter((d) => d.companyId === (company ?? null)))}
              />
            </Form.Item>
            <Form.Item name="canPublish" label="May approve and publish" valuePropName="checked">
              <Switch />
            </Form.Item>
          </>
        )}
        <Form.Item name="active" label="Active appointment" valuePropName="checked">
          <Switch />
        </Form.Item>
        <Form.Item
          name="reason"
          label="Reason"
          rules={[{ required: true, min: 4, whitespace: true }]}
        >
          <Input.TextArea rows={2} maxLength={1000} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
