'use client';
import { Alert, Button, Form, Modal, Select, Space } from 'antd';
import type { ApprovalRule, ApprovalRuleInput } from '@v1-docstor/contracts';
import { useApprovalChange } from '@/hooks/documents/use-approvals';
import { ScopeFields, named, type Options } from './approval-settings-editors';
export function RuleEditor(props: Options & { initial: ApprovalRule | null }) {
  const { initial, close } = props;
  const [form] = Form.useForm<ApprovalRuleInput>();
  const mode = Form.useWatch('mode', form);
  const change = useApprovalChange();
  return (
    <Modal
      open
      title="Approval process"
      width={640}
      mask={{ closable: false }}
      keyboard={false}
      closable={false}
      onCancel={close}
      confirmLoading={change.isPending}
      onOk={() => form.submit()}
      okText="Publish rule"
    >
      <Form
        layout="vertical"
        form={form}
        initialValues={initial ?? { mode: 'flexible', policy: 'strict', steps: [] }}
        onFinish={(v) =>
          change.mutate(
            {
              action: 'rules',
              data: {
                companyId: v.companyId ?? null,
                categoryId: v.categoryId ?? null,
                mode: v.mode,
                policy: v.mode === 'mandatory' ? 'strict' : v.policy,
                steps: v.mode === 'mandatory' ? v.steps : [],
              },
            },
            { onSuccess: close },
          )
        }
      >
        <ScopeFields options={props} locked={!!initial} />
        <Form.Item label="Routing" name="mode">
          <Select
            options={[
              { value: 'direct', label: 'Direct · one final approver' },
              { value: 'flexible', label: 'Flexible · approve or forward to a higher authority' },
              { value: 'mandatory', label: 'Mandatory · ordered decisions by role' },
            ]}
          />
        </Form.Item>
        {mode === 'mandatory' ? (
          <>
            <p>
              Place reviews before approvals. Each step requires a different person. Finish with an
              approval. No self-approval is permitted.
            </p>
            <Form.List name="steps">
              {(fields, { add, remove }) => (
                <div className="my-3">
                  {fields.map((field) => (
                    <Space key={field.key} align="start" wrap>
                      <Form.Item name={[field.name, 'kind']} rules={[{ required: true }]}>
                        <Select
                          style={{ width: 125 }}
                          options={[
                            { value: 'review', label: 'Review' },
                            { value: 'approve', label: 'Approval' },
                          ]}
                        />
                      </Form.Item>
                      <Form.Item name={[field.name, 'roleId']} rules={[{ required: true }]}>
                        <Select
                          style={{ width: 250 }}
                          placeholder="Required role"
                          options={named(props.settings.roles)}
                        />
                      </Form.Item>
                      <Button type="link" danger onClick={() => remove(field.name)}>
                        Remove
                      </Button>
                    </Space>
                  ))}
                  <Button disabled={fields.length >= 12} onClick={() => add({ kind: 'approve' })}>
                    Add step
                  </Button>
                </div>
              )}
            </Form.List>
          </>
        ) : (
          <Form.Item
            label="Executive self-approval policy"
            name="policy"
            rules={[{ required: true }]}
          >
            <Select
              options={[
                { value: 'strict', label: 'Strict · no self-approval' },
                { value: 'independent', label: 'Independent review before executive sign-off' },
                { value: 'executive', label: 'Executive self-approval with justification and MFA' },
              ]}
            />
          </Form.Item>
        )}
        <Alert
          showIcon
          type="info"
          title="Publishing replaces the active rule for this scope."
          description="New submissions use this rule. Existing review steps remain in place. A changed executive exception requires withdrawal and resubmission."
        />
      </Form>
    </Modal>
  );
}
