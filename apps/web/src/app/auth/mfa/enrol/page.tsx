'use client';

import { Suspense } from 'react';
import { Alert, Button, Form, Input, Spin, Typography } from 'antd';
import { AuthFlowShell } from '@/components/auth/auth-flow-shell';
import { useMfaEnrol } from '@/hooks/use-mfa-enrol';

function MfaEnrolContent() {
  const { loading, qrCodeUri, totpSecret, submitting, errorMessage, verifyCode } = useMfaEnrol();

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

      {qrCodeUri ? (
        <div className="mb-5 flex flex-col items-center rounded-xl border border-[#E8E4DD] bg-[#F8F7F4] p-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={qrCodeUri}
            alt="Scan QR code with your authenticator app"
            className="h-44 w-44 rounded-lg bg-white p-2"
          />
          {totpSecret ? (
            <div className="mt-3 text-center">
              <div className="text-[11.5px] font-medium text-[#5F5F5F]">Manual setup key</div>
              <Typography.Text copyable code className="text-[12px]">
                {totpSecret}
              </Typography.Text>
            </div>
          ) : null}
        </div>
      ) : null}

      <Form<{ code: string }>
        layout="vertical"
        requiredMark={false}
        onFinish={(values) => void verifyCode(values.code)}
      >
        <Form.Item
          label={
            <span className="text-[13px] font-semibold text-[#29251F]">
              6-digit verification code
            </span>
          }
          name="code"
          rules={[
            { required: true, message: 'Enter the 6-digit code from your authenticator app.' },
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
          Verify and complete MFA enrolment
        </Button>
      </Form>
    </>
  );
}

export default function MfaEnrolPage() {
  return (
    <AuthFlowShell
      title="Set up multi-factor authentication"
      subtitle="Scan the QR code using an authenticator app to protect your account."
    >
      <Suspense
        fallback={
          <div className="flex justify-center py-8">
            <Spin size="large" />
          </div>
        }
      >
        <MfaEnrolContent />
      </Suspense>
    </AuthFlowShell>
  );
}
