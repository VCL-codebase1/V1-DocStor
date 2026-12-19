'use client';

import { Suspense } from 'react';
import { Alert, Button, Form, Input, Spin } from 'antd';
import { AuthFlowShell } from '@/components/auth/auth-flow-shell';
import { useMfaVerify } from '@/hooks/use-mfa-verify';

function MfaVerifyContent() {
  const { loading, submitting, errorMessage, verifyCode } = useMfaVerify();

  if (loading) {
    return (
      <div className="flex justify-center py-8">
        <Spin size="large" />
      </div>
    );
  }

  return (
    <>
      {errorMessage ? <Alert className="mb-4" type="error" showIcon title={errorMessage} /> : null}

      <Form<{ code: string }>
        layout="vertical"
        requiredMark={false}
        onFinish={(values) => void verifyCode(values.code)}
      >
        <Form.Item
          label={
            <span className="text-[13px] font-semibold text-[#29251F]">Authenticator code</span>
          }
          name="code"
          rules={[
            { required: true, message: 'Enter your 6-digit authenticator code.' },
            { pattern: /^\d{6}$/, message: 'Enter a 6-digit numeric code.' },
          ]}
        >
          <Input size="large" placeholder="000000" maxLength={6} inputMode="numeric" />
        </Form.Item>

        <Button
          type="primary"
          htmlType="submit"
          size="large"
          block
          loading={submitting}
          disabled={submitting}
          className="font-semibold"
          style={{ backgroundColor: '#764E01', borderColor: '#764E01', height: 44 }}
        >
          Verify identity
        </Button>
      </Form>
    </>
  );
}

export default function MfaVerifyPage() {
  return (
    <AuthFlowShell
      title="Two-step verification"
      subtitle="Enter the verification code from your authenticator app to continue."
    >
      <Suspense
        fallback={
          <div className="flex justify-center py-8">
            <Spin size="large" />
          </div>
        }
      >
        <MfaVerifyContent />
      </Suspense>
    </AuthFlowShell>
  );
}
