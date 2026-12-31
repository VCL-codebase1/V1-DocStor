'use client';

import { useState } from 'react';
import { SafetyCertificateOutlined } from '@ant-design/icons';
import { Alert, Button, Form, Input, Modal } from 'antd';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { BRAND_COLORS } from '@/theme/brand-theme';

interface StepUpMfaModalProps {
  open: boolean;
  onCancel: () => void;
  onVerified: () => void;
}

export function StepUpMfaModal(props: StepUpMfaModalProps) {
  if (!props.open) return null;
  return <StepUpMfaModalContent {...props} />;
}

function StepUpMfaModalContent({ open, onCancel, onVerified }: StepUpMfaModalProps) {
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [form] = Form.useForm<{ code: string }>();

  const handleVerify = async (values: { code: string }) => {
    if (submitting) return;
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        setErrorMessage('Authentication service is unavailable.');
        return;
      }

      const { data, error: listErr } = await supabase.auth.mfa.listFactors();
      const totpFactor = data?.totp.find((f) => f.status === 'verified');
      if (listErr || !totpFactor) {
        setErrorMessage('No verified TOTP authenticator factor found for this account.');
        return;
      }

      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId: totpFactor.id,
        code: values.code.trim(),
      });
      if (error) {
        setErrorMessage('Invalid or expired 6-digit authenticator code. Try again.');
        return;
      }

      await supabase.auth.refreshSession().catch(() => undefined);
      form.resetFields();
      onVerified();
    } catch {
      setErrorMessage('Unable to complete step-up verification right now.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      zIndex={2000}
      closable={!submitting}
      onCancel={submitting ? undefined : onCancel}
      footer={null}
      centered
      mask={{ closable: false }}
      keyboard={false}
      width={440}
      title={
        <div className="flex items-center gap-2 text-[#29251F]">
          <SafetyCertificateOutlined style={{ color: BRAND_COLORS.brownPrimary }} />
          <span>Confirm identity (Step-Up MFA)</span>
        </div>
      }
    >
      <div className="space-y-4 pt-2">
        <Alert
          type="warning"
          showIcon
          title="Fresh verification required"
          description="Sensitive administrative and security actions require a recent 6-digit authenticator confirmation."
        />

        {errorMessage ? <Alert type="error" showIcon title={errorMessage} /> : null}

        <Form form={form} layout="vertical" requiredMark={false} onFinish={handleVerify}>
          <Form.Item
            label={
              <span className="text-[13px] font-semibold text-[#29251F]">Authenticator code</span>
            }
            name="code"
            rules={[
              { required: true, message: 'Enter your 6-digit TOTP code.' },
              { pattern: /^\d{6}$/, message: 'Enter a valid 6-digit numeric code.' },
            ]}
          >
            <Input size="large" maxLength={6} inputMode="numeric" placeholder="000000" autoFocus />
          </Form.Item>

          <div className="flex justify-end gap-2">
            <Button onClick={onCancel} disabled={submitting}>
              Cancel
            </Button>
            <Button
              type="primary"
              htmlType="submit"
              loading={submitting}
              style={{
                backgroundColor: BRAND_COLORS.brownPrimary,
                borderColor: BRAND_COLORS.brownPrimary,
              }}
            >
              Verify &amp; continue
            </Button>
          </div>
        </Form>
      </div>
    </Modal>
  );
}
