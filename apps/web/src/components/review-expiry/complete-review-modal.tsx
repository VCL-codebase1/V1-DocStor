'use client';

import { useEffect } from 'react';
import { Form, Input, Modal, Radio, Switch } from 'antd';
import type { CompleteReviewInput, ReviewOutcome } from '@v1-docstor/contracts';

interface CompleteValues {
  outcome: ReviewOutcome;
  notes: string;
  useDefaultCycle: boolean;
  nextReviewDate?: string;
}

interface CompleteReviewModalProps {
  open: boolean;
  documentRef: string;
  defaultCycleDays: number;
  submitting: boolean;
  onCancel: () => void;
  onSubmit: (payload: CompleteReviewInput) => Promise<void>;
}

export function CompleteReviewModal(props: CompleteReviewModalProps) {
  if (!props.open) return null;
  return <CompleteReviewModalContent {...props} />;
}

function CompleteReviewModalContent({
  open,
  documentRef,
  defaultCycleDays,
  submitting,
  onCancel,
  onSubmit,
}: CompleteReviewModalProps) {
  const [form] = Form.useForm<CompleteValues>();
  const useDefaultCycle = Form.useWatch('useDefaultCycle', form) ?? true;
  const outcome = Form.useWatch('outcome', form) ?? 'confirmed_current';

  useEffect(() => {
    if (!open) return;
    form.setFieldsValue({
      outcome: 'confirmed_current',
      notes: '',
      useDefaultCycle: true,
      nextReviewDate: '',
    });
  }, [form, open]);

  const handleFinish = async (values: CompleteValues) => {
    const trimmedDate = values.nextReviewDate?.trim();
    await onSubmit({
      outcome: values.outcome,
      notes: values.notes.trim(),
      useDefaultCycle: values.useDefaultCycle,
      nextReviewDate:
        !values.useDefaultCycle && trimmedDate ? `${trimmedDate}T12:00:00.000Z` : undefined,
    });
  };

  return (
    <Modal
      open={open}
      title={`Complete review — ${documentRef}`}
      okText="Record review"
      confirmLoading={submitting}
      mask={{ closable: false }}
      keyboard={false}
      onCancel={onCancel}
      onOk={() => void form.submit()}
      width={520}
    >
      <Form form={form} layout="vertical" onFinish={(v) => void handleFinish(v)}>
        <Form.Item
          name="outcome"
          label="Review outcome"
          rules={[{ required: true, message: 'Select an outcome.' }]}
        >
          <Radio.Group className="flex flex-col gap-2">
            <Radio value="confirmed_current">
              Confirmed current — keep effective status unchanged
            </Radio>
            <Radio value="revision_initiated">
              Revision initiated — a new draft revision will be prepared
            </Radio>
            <Radio value="marked_for_retirement">
              Marked for retirement — flag for archival/withdrawal
            </Radio>
          </Radio.Group>
        </Form.Item>
        {outcome !== 'marked_for_retirement' ? (
          <>
            <Form.Item
              name="useDefaultCycle"
              label={`Automatically schedule next review (+${defaultCycleDays} days)`}
              valuePropName="checked"
            >
              <Switch />
            </Form.Item>
            {!useDefaultCycle ? (
              <Form.Item name="nextReviewDate" label="Next review date">
                <Input type="date" />
              </Form.Item>
            ) : null}
          </>
        ) : null}
        <Form.Item
          name="notes"
          label="Review summary & rationale"
          rules={[
            { required: true, message: 'Enter a review summary.' },
            { min: 4, message: 'Provide at least 4 characters.' },
          ]}
        >
          <Input.TextArea
            rows={3}
            maxLength={1000}
            placeholder="Document findings and confirmation…"
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
