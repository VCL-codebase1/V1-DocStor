'use client';

import { useState } from 'react';
import { Alert, Button, Form, Input, Result } from 'antd';
import Link from 'next/link';
import { PasswordRulesChecklist } from '@/components/auth/password-rules-checklist';
import { useResetPassword, type ResetPasswordValues } from '@/hooks/use-reset-password';

export function ResetPasswordView() {
  const { verifyingLink, submitting, errorMessage, completed, handleSubmit } = useResetPassword();
  const [draftPassword, setDraftPassword] = useState('');

  if (completed) {
    return (
      <Result
        status="success"
        title="Password updated"
        subTitle="Your password has been updated. Redirecting you to sign in."
        extra={
          <Link href="/login">
            <Button type="primary" style={{ backgroundColor: '#764E01', borderColor: '#764E01' }}>
              Continue to sign in
            </Button>
          </Link>
        }
      />
    );
  }

  return (
    <>
      {errorMessage ? <Alert className="mb-4" type="error" showIcon title={errorMessage} /> : null}

      <Form<ResetPasswordValues>
        layout="vertical"
        requiredMark={false}
        onFinish={(values) => void handleSubmit(values)}
      >
        <Form.Item
          label={<span className="text-[13px] font-semibold text-[#29251F]">New password</span>}
          name="password"
          rules={[{ required: true, message: 'Enter a new password.' }]}
        >
          <Input.Password
            size="large"
            placeholder="Enter strong password"
            autoComplete="new-password"
            onChange={(e) => setDraftPassword(e.target.value)}
          />
        </Form.Item>

        <div className="mb-4">
          <PasswordRulesChecklist password={draftPassword} />
        </div>

        <Form.Item
          label={<span className="text-[13px] font-semibold text-[#29251F]">Confirm password</span>}
          name="confirmPassword"
          rules={[{ required: true, message: 'Confirm your new password.' }]}
        >
          <Input.Password
            size="large"
            placeholder="Re-enter password"
            autoComplete="new-password"
          />
        </Form.Item>

        <Button
          type="primary"
          htmlType="submit"
          size="large"
          block
          loading={verifyingLink || submitting}
          disabled={verifyingLink || submitting}
          className="font-semibold"
          style={{ backgroundColor: '#764E01', borderColor: '#764E01', height: 44 }}
        >
          Update password
        </Button>
      </Form>
    </>
  );
}
