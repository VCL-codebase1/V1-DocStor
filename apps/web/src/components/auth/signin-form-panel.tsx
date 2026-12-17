'use client';

import Link from 'next/link';
import { LockOutlined, QuestionCircleOutlined } from '@ant-design/icons';
import { Alert, Button, Form, Input, Popover } from 'antd';
import { BrandLogo } from '@/components/shared/brand-logo';
import { useSignInForm, type SignInFormValues } from '@/hooks/use-signin-form';

export function SignInFormPanel() {
  const { submitting, authNotice, dismissNotice, handleSubmit } = useSignInForm();

  return (
    <main className="flex w-full flex-col justify-between bg-white px-6 py-6 sm:px-10 lg:w-[51%]">
      <div className="flex items-center justify-between">
        <Link href="/dashboard" className="text-[13px] font-medium text-[#764E01] hover:underline">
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
          <Button
            type="text"
            size="small"
            icon={<QuestionCircleOutlined />}
            className="text-[13px] text-[#5F5F5F]"
          >
            Need help?
          </Button>
        </Popover>
      </div>

      <div className="mx-auto my-auto w-full max-w-[380px] py-10">
        <div className="mb-7 text-center">
          <BrandLogo variant="auth" />
          <h2 className="mt-3 mb-1.5 text-[30px] font-bold leading-tight tracking-[-0.02em] text-[#1A1816]">
            Welcome back
          </h2>
          <p className="m-0 text-[14px] font-normal text-[#6B6660]">
            Sign in to your Docstor workspace.
          </p>
        </div>

        {authNotice ? (
          <Alert
            className="mb-5"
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
            label={<span className="text-[13px] font-semibold text-[#29251F]">Work email</span>}
            name="email"
            className="mb-4"
            rules={[
              { required: true, message: 'Enter your work email address.' },
              { type: 'email', message: 'Enter a valid email address.' },
            ]}
          >
            <Input size="large" placeholder="name@company.com" autoComplete="email" />
          </Form.Item>

          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="signin-password" className="text-[13px] font-semibold text-[#29251F]">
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
                className="cursor-pointer border-0 bg-transparent p-0 text-[12.5px] font-semibold text-[#764E01] hover:underline"
              >
                Forgot password?
              </button>
            </Popover>
          </div>

          <Form.Item
            name="password"
            className="mb-5"
            rules={[{ required: true, message: 'Enter your password.' }]}
          >
            <Input.Password
              id="signin-password"
              size="large"
              placeholder="Enter your password"
              autoComplete="current-password"
            />
          </Form.Item>

          <Form.Item className="mb-6">
            <Button
              type="primary"
              htmlType="submit"
              size="large"
              block
              loading={submitting}
              className="font-semibold"
              style={{ backgroundColor: '#764E01', borderColor: '#764E01', height: 44 }}
            >
              Sign in
            </Button>
          </Form.Item>
        </Form>

        <div className="space-y-4 text-center text-[13px] text-[#5F5F5F]">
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
          <div className="flex items-center justify-center gap-1.5 text-[12px] text-[#7D756A]">
            <LockOutlined />
            <span>Your organisation manages access and security.</span>
          </div>
        </div>
      </div>

      <footer className="flex items-center justify-between text-[12px] text-[#8A8175]">
        <span>© 2026 V1-DocStor</span>
        <span>Store. Control. Secure.</span>
      </footer>
    </main>
  );
}
