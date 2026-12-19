'use client';

import { useState } from 'react';
import { Alert, Button, Form, Input, Result, Spin } from 'antd';
import Link from 'next/link';
import { PasswordRulesChecklist } from '@/components/auth/password-rules-checklist';
import { useActivateAccount, type ActivateAccountValues } from '@/hooks/use-activate-account';

export function ActivateAccountView() {
  const {
    loadingSession,
    hasSession,
    isExistingActiveUser,
    email,
    submitting,
    errorMessage,
    activated,
    handleSubmit,
    handleAcceptExistingUserInvitation,
  } = useActivateAccount();
  const [draftPassword, setDraftPassword] = useState('');

  if (loadingSession) {
    return (
      <div className="flex justify-center py-8">
        <Spin size="large" />
      </div>
    );
  }

  if (activated) {
    return (
      <Result
        status="success"
        title="Account activated"
        subTitle="Your identity has been verified and activated. Proceeding to workspace setup."
      />
    );
  }

  if (!hasSession) {
    return (
      <Result
        status={errorMessage ? 'warning' : 'info'}
        title={errorMessage ? 'Activation link invalid or expired' : 'Activation link required'}
        subTitle={
          errorMessage ??
          'Account activation requires an active invitation or email verification link issued by your organisation administrator.'
        }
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

  if (isExistingActiveUser) {
    return (
      <div className="space-y-4">
        {email ? (
          <Alert
            type="info"
            showIcon
            title="Signed in as existing Docstor user"
            description={`Accept your pending invitation for ${email}. Your existing password and MFA setup will be preserved.`}
          />
        ) : null}

        {errorMessage ? <Alert type="error" showIcon title={errorMessage} /> : null}

        <Button
          type="primary"
          size="large"
          block
          loading={submitting}
          disabled={submitting}
          className="font-semibold"
          style={{ backgroundColor: '#764E01', borderColor: '#764E01', height: 44 }}
          onClick={() => void handleAcceptExistingUserInvitation()}
        >
          Accept invitation &amp; continue
        </Button>
      </div>
    );
  }

  return (
    <>
      {email ? (
        <Alert
          className="mb-4"
          type="info"
          showIcon
          title="Verified invitation identity"
          description={`Activating access for ${email}.`}
        />
      ) : null}

      {errorMessage ? <Alert className="mb-4" type="error" showIcon title={errorMessage} /> : null}

      <Form<ActivateAccountValues>
        layout="vertical"
        requiredMark={false}
        onFinish={(values) => void handleSubmit(values)}
      >
        <Form.Item
          label={<span className="text-[13px] font-semibold text-[#29251F]">Full name</span>}
          name="displayName"
          rules={[
            { required: true, message: 'Enter your full display name.' },
            { min: 2, message: 'Name must be at least 2 characters.' },
          ]}
        >
          <Input size="large" placeholder="Enter your full name" autoComplete="name" />
        </Form.Item>

        <Form.Item
          label={<span className="text-[13px] font-semibold text-[#29251F]">Create password</span>}
          name="password"
          rules={[{ required: true, message: 'Create a strong password.' }]}
        >
          <Input.Password
            size="large"
            placeholder="Create your password"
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
          rules={[{ required: true, message: 'Confirm your password.' }]}
        >
          <Input.Password
            size="large"
            placeholder="Re-enter your password"
            autoComplete="new-password"
          />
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
          Activate account & continue
        </Button>
      </Form>
    </>
  );
}
