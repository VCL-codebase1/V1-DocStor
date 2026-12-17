'use client';

import Link from 'next/link';
import { LockOutlined, QuestionCircleOutlined } from '@ant-design/icons';
import { Alert, Button, Form, Input, Popover, Typography } from 'antd';
import { BrandLogo } from '@/components/shared/brand-logo';
import { useSignInForm, type SignInFormValues } from '@/hooks/use-signin-form';

export function SignInFormPanel() {
  const { submitting, authNotice, dismissNotice, handleSubmit } = useSignInForm();

  return (
    <main className="flex w-full flex-col justify-between bg-white px-6 py-6 sm:px-12 lg:w-1/2">
      <div className="flex items-center justify-between">
        <Link href="/dashboard" className="text-xs font-medium text-[#764E01]">
          ← Demo Workspace
        </Link>

        <Popover
          placement="bottomRight"
          title="Sign-in Support"
          content={
            <div className="max-w-xs text-xs text-[#5F5F5F]">
              Access is provisioned by your organisation administrator. Self-service password reset
              and Supabase Auth activate in PROMPT-003.
            </div>
          }
          trigger="click"
        >
          <Button type="text" size="small" icon={<QuestionCircleOutlined />}>
            Need help?
          </Button>
        </Popover>
      </div>

      <div className="mx-auto my-auto w-full max-w-sm py-8">
        <div className="mb-6 text-center">
          <BrandLogo variant="auth" />
          <Typography.Title level={2} style={{ margin: '16px 0 4px 0', fontWeight: 700 }}>
            Welcome back
          </Typography.Title>
          <Typography.Text type="secondary">Sign in to your Docstor workspace.</Typography.Text>
        </div>

        {authNotice ? (
          <Alert
            className="mb-4"
            type="info"
            showIcon
            closable
            onClose={dismissNotice}
            title="Authentication pending integration"
            description={authNotice}
          />
        ) : null}

        <Form<SignInFormValues>
          layout="vertical"
          requiredMark={false}
          onFinish={() => void handleSubmit()}
        >
          <Form.Item
            label="Work email"
            name="email"
            rules={[
              { required: true, message: 'Enter your work email address.' },
              { type: 'email', message: 'Enter a valid email address.' },
            ]}
          >
            <Input placeholder="name@company.com" autoComplete="email" />
          </Form.Item>

          <div className="mb-1 flex items-center justify-between">
            <label htmlFor="signin-password" className="text-sm font-medium text-[#29251F]">
              Password
            </label>
            <Popover
              trigger="click"
              title="Password recovery"
              content={
                <div className="max-w-xs text-xs text-[#5F5F5F]">
                  Password reset emails will connect with Supabase Auth in PROMPT-003. Contact your
                  administrator for account assistance.
                </div>
              }
            >
              <button
                type="button"
                className="cursor-pointer border-0 bg-transparent p-0 text-xs font-medium text-[#764E01] hover:underline"
              >
                Forgot password?
              </button>
            </Popover>
          </div>

          <Form.Item name="password" rules={[{ required: true, message: 'Enter your password.' }]}>
            <Input.Password
              id="signin-password"
              placeholder="Enter your password"
              autoComplete="current-password"
            />
          </Form.Item>

          <Form.Item className="mt-4 mb-5">
            <Button type="primary" htmlType="submit" block loading={submitting}>
              Sign in
            </Button>
          </Form.Item>
        </Form>

        <div className="space-y-2 text-center text-xs text-[#5F5F5F]">
          <div>
            New to Docstor?{' '}
            <Popover
              trigger="click"
              title="Workspace onboarding"
              content={
                <div className="max-w-xs text-xs text-[#5F5F5F]">
                  Accounts are invitation-only and managed by your organisation administrator.
                </div>
              }
            >
              <button
                type="button"
                className="cursor-pointer border-0 bg-transparent p-0 font-semibold text-[#764E01] hover:underline"
              >
                Contact your administrator
              </button>
            </Popover>
          </div>
          <div className="flex items-center justify-center gap-1.5 text-[#8A8175]">
            <LockOutlined />
            <span>Your organisation manages access and security.</span>
          </div>
        </div>
      </div>

      <footer className="flex items-center justify-between text-xs text-[#8A8175]">
        <span>© 2026 V1-DocStor</span>
        <span>Store. Control. Secure.</span>
      </footer>
    </main>
  );
}
