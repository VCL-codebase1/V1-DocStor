'use client';

import { useEffect } from 'react';
import { Alert, Form, Input, Modal, Select } from 'antd';
import type {
  CompanySummaryItem,
  CreateLegalHoldInput,
  LegalHoldScope,
} from '@v1-docstor/contracts';

interface HoldFormValues {
  title: string;
  referenceCode: string;
  scopeType: LegalHoldScope;
  companyId?: string;
  reason: string;
}

interface ApplyLegalHoldModalProps {
  open: boolean;
  presetDocument?: { documentId: string; reference: string; title: string } | null;
  companies: CompanySummaryItem[];
  submitting: boolean;
  onCancel: () => void;
  onSubmit: (payload: CreateLegalHoldInput) => Promise<void>;
}

export function ApplyLegalHoldModal(props: ApplyLegalHoldModalProps) {
  if (!props.open) return null;
  return <ApplyLegalHoldModalContent {...props} />;
}

function ApplyLegalHoldModalContent({
  open,
  presetDocument,
  companies,
  submitting,
  onCancel,
  onSubmit,
}: ApplyLegalHoldModalProps) {
  const [form] = Form.useForm<HoldFormValues>();
  const scopeType = Form.useWatch('scopeType', form) ?? (presetDocument ? 'document' : 'company');

  useEffect(() => {
    if (!open) return;
    form.setFieldsValue({
      title: presetDocument ? `Hold: ${presetDocument.reference}` : '',
      referenceCode: '',
      scopeType: presetDocument ? 'document' : 'company',
      companyId: undefined,
      reason: '',
    });
  }, [form, open, presetDocument]);

  return (
    <Modal
      open={open}
      title={presetDocument ? `Apply legal hold — ${presetDocument.reference}` : 'Apply legal hold'}
      okText="Apply legal hold"
      okButtonProps={{ danger: true }}
      confirmLoading={submitting}
      mask={{ closable: false }}
      keyboard={false}
      onCancel={onCancel}
      onOk={() => void form.submit()}
      width={540}
    >
      <Alert
        type="warning"
        showIcon
        className="mb-4"
        title="Fresh MFA verification required"
        description="Active legal holds block disposal and metadata mutation at both the API and database levels until explicitly released."
      />
      <Form
        form={form}
        layout="vertical"
        onFinish={(v) =>
          void onSubmit({
            title: v.title.trim(),
            referenceCode: v.referenceCode.trim(),
            reason: v.reason.trim(),
            scopeType: presetDocument ? 'document' : v.scopeType,
            companyId: !presetDocument && v.scopeType === 'company' ? v.companyId : null,
            documentId: presetDocument ? presetDocument.documentId : null,
          })
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Form.Item
            name="title"
            label="Hold title"
            rules={[{ required: true, min: 3, message: 'Enter a hold title.' }]}
          >
            <Input maxLength={200} placeholder="e.g. FY26 Regulatory Inquiry" />
          </Form.Item>
          <Form.Item
            name="referenceCode"
            label="Reference code"
            rules={[
              { required: true, min: 2, message: 'Enter a unique reference code.' },
              {
                pattern: /^[A-Za-z0-9\-_/]+$/,
                message: 'Use letters, numbers, hyphens, underscores or slashes.',
              },
            ]}
          >
            <Input maxLength={60} placeholder="e.g. HOLD-2026-001" />
          </Form.Item>
        </div>
        {presetDocument ? (
          <Form.Item label="Target document">
            <Input readOnly value={`${presetDocument.reference} — ${presetDocument.title}`} />
          </Form.Item>
        ) : (
          <>
            <Form.Item name="scopeType" label="Hold scope" rules={[{ required: true }]}>
              <Select
                options={[
                  { value: 'tenant', label: 'Tenant-wide (all companies & documents)' },
                  { value: 'company', label: 'Specific company' },
                ]}
              />
            </Form.Item>
            {scopeType === 'company' ? (
              <Form.Item
                name="companyId"
                label="Company"
                rules={[{ required: true, message: 'Select a company.' }]}
              >
                <Select
                  placeholder="Select company"
                  options={companies.map((c) => ({ value: c.id, label: c.displayName }))}
                />
              </Form.Item>
            ) : null}
          </>
        )}
        <Form.Item
          name="reason"
          label="Legal justification"
          rules={[
            { required: true, message: 'Provide a justification.' },
            { min: 6, message: 'Provide at least 6 characters.' },
          ]}
        >
          <Input.TextArea
            rows={3}
            maxLength={2000}
            placeholder="Matter number, counsel instruction or audit mandate…"
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
