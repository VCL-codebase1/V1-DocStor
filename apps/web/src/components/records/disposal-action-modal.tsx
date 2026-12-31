'use client';

import { useEffect } from 'react';
import { Alert, Form, Input, Modal } from 'antd';

export type DisposalModalMode = 'queue' | 'cancel' | 'execute' | 'release_hold' | 'archive_policy';

const COPY: Record<
  DisposalModalMode,
  { title: string; okText: string; danger: boolean; notice?: string; label: string }
> = {
  queue: {
    title: 'Queue record for disposal',
    okText: 'Queue for disposal',
    danger: false,
    label: 'Reason for queuing',
    notice:
      'Queued records require explicit final sign-off and fresh MFA before permanent file destruction.',
  },
  cancel: {
    title: 'Cancel disposal & return to archive',
    okText: 'Return to archive',
    danger: false,
    label: 'Reason for cancellation',
  },
  execute: {
    title: 'Execute final disposal',
    okText: 'Permanently dispose',
    danger: true,
    label: 'Authorisation reason',
    notice:
      'Irreversible action (requires fresh MFA). Stored files will be removed, storage quota reclaimed, and an immutable Certificate of Destruction issued.',
  },
  release_hold: {
    title: 'Release legal hold',
    okText: 'Release hold',
    danger: true,
    label: 'Release justification',
    notice:
      'Releasing a legal hold requires fresh MFA verification and is permanently recorded in the audit log.',
  },
  archive_policy: {
    title: 'Archive retention policy',
    okText: 'Archive policy',
    danger: true,
    label: 'Reason for archiving policy',
  },
};

interface DisposalActionModalProps {
  open: boolean;
  mode: DisposalModalMode;
  subjectLabel: string;
  submitting: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => Promise<void>;
}

export function DisposalActionModal(props: DisposalActionModalProps) {
  if (!props.open) return null;
  return <DisposalActionModalContent {...props} />;
}

function DisposalActionModalContent({
  open,
  mode,
  subjectLabel,
  submitting,
  onCancel,
  onConfirm,
}: DisposalActionModalProps) {
  const [form] = Form.useForm<{ reason: string }>();
  const cfg = COPY[mode];

  useEffect(() => {
    if (open) form.resetFields();
  }, [form, open]);

  return (
    <Modal
      open={open}
      title={`${cfg.title} — ${subjectLabel}`}
      okText={cfg.okText}
      okButtonProps={{ danger: cfg.danger }}
      confirmLoading={submitting}
      mask={{ closable: false }}
      keyboard={false}
      onCancel={onCancel}
      onOk={() => void form.submit()}
      width={500}
    >
      {cfg.notice ? (
        <Alert type={cfg.danger ? 'error' : 'info'} showIcon className="mb-4" title={cfg.notice} />
      ) : null}
      <Form form={form} layout="vertical" onFinish={(v) => void onConfirm(v.reason.trim())}>
        <Form.Item
          name="reason"
          label={cfg.label}
          rules={[
            { required: true, message: 'Provide a justification.' },
            { min: 6, message: 'Provide at least 6 characters.' },
          ]}
        >
          <Input.TextArea
            rows={3}
            maxLength={1000}
            placeholder="Document your decision for the immutable audit trail…"
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
