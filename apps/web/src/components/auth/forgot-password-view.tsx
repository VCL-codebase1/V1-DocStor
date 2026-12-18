'use client';

import { Alert, Button, Form, Input, Result } from 'antd';
import Link from 'next/link';
import { useForgotPassword, type ForgotPasswordValues } from '@/hooks/use-forgot-password';

export function ForgotPasswordView() {
  const { submitting, submitted, errorMessage, handleSubmit } = useForgotPassword();

  if (submitted) {
    return (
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
    );
  }

  return (
    <>
      {errorMessage ? <Alert className="mb-4" type="error" showIcon title={errorMessage} /> : null}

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
  );
}
