'use client';

import { useEffect } from 'react';
import { Form, Input, InputNumber, Modal, Radio, Select } from 'antd';
import type {
  CompanySummaryItem,
  CreateRetentionPolicyInput,
  DispositionAction,
  DocumentCategoryItem,
  RetentionPolicyItem,
  RetentionTrigger,
  UpdateRetentionPolicyInput,
} from '@v1-docstor/contracts';

interface PolicyValues {
  name: string;
  description?: string;
  companyId?: string | null;
  categoryId?: string | null;
  retentionYears: number;
  retentionMonths: number;
  triggerEvent: RetentionTrigger;
  dispositionAction: DispositionAction;
}

interface RetentionPolicyModalProps {
  open: boolean;
  editing: RetentionPolicyItem | null;
  companies: CompanySummaryItem[];
  categories: DocumentCategoryItem[];
  submitting: boolean;
  onCancel: () => void;
  onCreate: (payload: CreateRetentionPolicyInput) => Promise<void>;
  onUpdate: (policyId: string, payload: UpdateRetentionPolicyInput) => Promise<void>;
}

export function RetentionPolicyModal(props: RetentionPolicyModalProps) {
  if (!props.open) return null;
  return <RetentionPolicyModalContent {...props} />;
}

function RetentionPolicyModalContent({
  open,
  editing,
  companies,
  categories,
  submitting,
  onCancel,
  onCreate,
  onUpdate,
}: RetentionPolicyModalProps) {
  const [form] = Form.useForm<PolicyValues>();
  const action = Form.useWatch('dispositionAction', form) ?? 'review_before_disposal';

  useEffect(() => {
    if (!open) return;
    if (editing) {
      form.setFieldsValue({
        name: editing.name,
        description: editing.description ?? '',
        companyId: editing.companyId ?? undefined,
        categoryId: editing.categoryId ?? undefined,
        retentionYears: editing.retentionYears,
        retentionMonths: editing.retentionMonths,
        triggerEvent: editing.triggerEvent,
        dispositionAction: editing.dispositionAction,
      });
    } else {
      form.setFieldsValue({
        name: '',
        description: '',
        companyId: undefined,
        categoryId: undefined,
        retentionYears: 7,
        retentionMonths: 0,
        triggerEvent: 'archived',
        dispositionAction: 'review_before_disposal',
      });
    }
  }, [editing, form, open]);

  const handleFinish = async (v: PolicyValues) => {
    if (editing) {
      await onUpdate(editing.id, {
        name: v.name.trim(),
        description: v.description?.trim() || null,
        retentionYears: v.dispositionAction === 'permanent_archive' ? 0 : v.retentionYears,
        retentionMonths: v.dispositionAction === 'permanent_archive' ? 0 : v.retentionMonths,
        triggerEvent: v.triggerEvent,
        dispositionAction: v.dispositionAction,
      });
    } else {
      await onCreate({
        name: v.name.trim(),
        description: v.description?.trim() || null,
        companyId: v.companyId ?? null,
        categoryId: v.categoryId ?? null,
        retentionYears: v.dispositionAction === 'permanent_archive' ? 0 : v.retentionYears,
        retentionMonths: v.dispositionAction === 'permanent_archive' ? 0 : v.retentionMonths,
        triggerEvent: v.triggerEvent,
        dispositionAction: v.dispositionAction,
      });
    }
  };

  return (
    <Modal
      open={open}
      title={editing ? 'Edit retention policy' : 'Create retention policy'}
      okText={editing ? 'Save changes' : 'Create policy'}
      confirmLoading={submitting}
      mask={{ closable: false }}
      keyboard={false}
      onCancel={onCancel}
      onOk={() => void form.submit()}
      width={560}
    >
      <Form form={form} layout="vertical" onFinish={(v) => void handleFinish(v)}>
        <Form.Item
          name="name"
          label="Policy name"
          rules={[{ required: true, min: 2, message: 'Enter a policy name.' }]}
        >
          <Input maxLength={160} placeholder="e.g. Financial Records — 7 Years" />
        </Form.Item>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Form.Item name="companyId" label="Company scope">
            <Select
              allowClear
              disabled={Boolean(editing)}
              placeholder="All companies (tenant default)"
              options={companies.map((c) => ({ value: c.id, label: c.displayName }))}
            />
          </Form.Item>
          <Form.Item name="categoryId" label="Category scope">
            <Select
              allowClear
              disabled={Boolean(editing)}
              placeholder="All categories"
              options={categories.map((c) => ({ value: c.id, label: `${c.code} — ${c.name}` }))}
            />
          </Form.Item>
        </div>
        <Form.Item name="dispositionAction" label="Disposition rule">
          <Radio.Group>
            <Radio value="review_before_disposal">Review before disposal</Radio>
            <Radio value="permanent_archive">Permanent archive (never dispose)</Radio>
          </Radio.Group>
        </Form.Item>
        {action !== 'permanent_archive' ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Form.Item name="retentionYears" label="Years">
              <InputNumber className="w-full" min={0} max={100} />
            </Form.Item>
            <Form.Item name="retentionMonths" label="Months">
              <InputNumber className="w-full" min={0} max={11} />
            </Form.Item>
            <Form.Item name="triggerEvent" label="Starts from">
              <Select
                options={[
                  { value: 'archived', label: 'Archival date' },
                  { value: 'expired', label: 'Expiry date' },
                  { value: 'effective', label: 'Effective date' },
                  { value: 'created', label: 'Creation date' },
                ]}
              />
            </Form.Item>
          </div>
        ) : null}
        <Form.Item name="description" label="Description (optional)">
          <Input.TextArea rows={2} maxLength={1000} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
