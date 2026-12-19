'use client';

import { useState } from 'react';
import { Input, Modal } from 'antd';
import { UI_COLORS } from '@/theme/brand-theme';

interface LifecycleReasonModalProps {
  open: boolean;
  title: string;
  description?: string;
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
    setReason('');
  };

  return (
    <Modal
      open={open}
      title={title}
      maskClosable={false}
      keyboard={false}
      okText={okText}
      okButtonProps={{ danger, disabled: reason.trim().length < 3 }}
      confirmLoading={confirmLoading}
      onCancel={handleClose}
      onOk={handleOk}
    >
      {description ? (
        <p className="mb-3 text-[13px]" style={{ color: UI_COLORS.textSecondary }}>
          {description}
        </p>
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
