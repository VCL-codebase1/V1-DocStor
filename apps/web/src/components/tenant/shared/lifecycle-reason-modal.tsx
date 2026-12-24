'use client';

import { useState, type ReactNode } from 'react';
import { Input, Modal } from 'antd';
import { UI_COLORS } from '@/theme/brand-theme';

interface LifecycleReasonModalProps {
  open: boolean;
  title: string;
  description?: ReactNode;
  placeholder?: string;
  okText?: string;
  danger?: boolean;
  confirmLoading?: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}

export function LifecycleReasonModal({
  open,
  title,
  description,
  placeholder = 'Provide a reason for this change...',
  okText = 'Confirm',
  danger = false,
  confirmLoading = false,
  onCancel,
  onConfirm,
}: LifecycleReasonModalProps) {
  const [reason, setReason] = useState('');

  const handleClose = () => {
    setReason('');
    onCancel();
  };

  const handleOk = () => {
    const trimmed = reason.trim();
    if (trimmed.length < 3) return;
    onConfirm(trimmed);
  };

  return (
    <Modal
      open={open}
      title={title}
      mask={{ closable: false }}
      closable={!confirmLoading}
      cancelButtonProps={{ disabled: confirmLoading }}
      keyboard={false}
      okText={okText}
      okButtonProps={{ danger, disabled: reason.trim().length < 3 }}
      confirmLoading={confirmLoading}
      onCancel={handleClose}
      afterClose={() => setReason('')}
      onOk={handleOk}
    >
      {description ? (
        <div className="mb-3 text-[13px]" style={{ color: UI_COLORS.textSecondary }}>
          {description}
        </div>
      ) : null}
      <Input.TextArea
        rows={3}
        maxLength={500}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder={placeholder}
      />
    </Modal>
  );
}
