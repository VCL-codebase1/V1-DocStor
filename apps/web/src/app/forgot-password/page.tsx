'use client';

import { Alert, Button, Form, Input, Result } from 'antd';
import Link from 'next/link';
import { AuthFlowShell } from '@/components/auth/auth-flow-shell';
import { useForgotPassword, type ForgotPasswordValues } from '@/hooks/use-forgot-password';

export default function ForgotPasswordPage() {
  const { submitting, submitted, errorMessage, handleSubmit } = useForgotPassword();

  return (
    <AuthFlowShell
      title="Reset your password"
      subtitle="Enter your work email and, if an active account matches, recovery instructions will be sent."
    >
      {submitted ? (
        <Result
          status="success"
          title="Check your inbox"
          subTitle="If an activated Docstor account exists for that email address, a password reset link has been sent."
          extra={
            <Link href="/login">
              <Button type="primary" style={{ backgroundColor: '#764E01', borderColor: '#764E01' }}>
                Return to sign in
              </Button>
            </Link>
          }
        />
      ) : (
        <>
          {errorMessage ? (
            <Alert className="mb-4" type="error" showIcon title={errorMessage} />
          ) : null}

          <Form<ForgotPasswordValues>
            layout="vertical"
            requiredMark={false}
            onFinish={(values) => void handleSubmit(values)}
          >
            <Form.Item
              label={<span className="text-[13px] font-semibold text-[#29251F]">Work email</span>}
              name="email"
              rules={[
                { required: true, message: 'Enter your work email address.' },
                { type: 'email', message: 'Enter a valid email address.' },
              ]}
            >
              <Input size="large" placeholder="name@company.com" autoComplete="email" />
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
              Send recovery instructions
            </Button>
          </Form>
        </>
      )}
    </AuthFlowShell>
  );
}
