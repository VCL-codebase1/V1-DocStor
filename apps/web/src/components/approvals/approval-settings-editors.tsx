'use client';
import { Alert, Form, Input, InputNumber, Modal, Select, Switch } from 'antd';
import type {
  ApprovalAuthority,
  ApprovalConfiguration,
  AuthorityInput,
  CompanySummaryItem,
  DepartmentSummaryItem,
  DocumentCategoryItem,
} from '@v1-docstor/contracts';
import { useApprovalChange } from '@/hooks/documents/use-approvals';
export interface Options {
  companies: CompanySummaryItem[];
  departments: DepartmentSummaryItem[];
  categories: DocumentCategoryItem[];
  settings: ApprovalConfiguration;
  close: () => void;
}
export function named(rows: { id: string; name: string }[]) {
  return rows.map((x) => ({ value: x.id, label: x.name }));
}
export function ScopeFields({
  options,
  locked,
  onCompanyChange,
}: {
  options: Options;
  locked?: boolean;
  onCompanyChange?: () => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Form.Item label="Company" name="companyId">
        <Select
          showSearch={{ optionFilterProp: 'label' }}
          disabled={locked}
          onChange={onCompanyChange}
          allowClear
          placeholder="Workspace"
          options={options.companies.map((c) => ({ value: c.id, label: c.displayName }))}
        />
      </Form.Item>
      <Form.Item label="Category" name="categoryId">
        <Select
          showSearch={{ optionFilterProp: 'label' }}
          disabled={locked}
          allowClear
          placeholder="All categories"
          options={named(options.categories)}
        />
      </Form.Item>
    </div>
  );
}
export function AuthorityEditor(props: Options & { initial: ApprovalAuthority | null }) {
  const { initial, settings, close } = props;
  const [form] = Form.useForm<AuthorityInput>();
  const level = Form.useWatch('level', form);
  const company = Form.useWatch('companyId', form);
  const exec = level === 100;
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
        initialValues={initial ?? { active: true, level: 10, oversight: false, canPublish: false }}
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
          name="level"
          label="Authority level (1–100)"
          rules={[{ required: true, type: 'integer', min: 1, max: 100 }]}
        >
          <InputNumber min={1} max={100} />
        </Form.Item>
        {exec ? (
          <>
            <Alert
              showIcon
              className="mb-3"
              type="warning"
              title="Workspace executive"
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
