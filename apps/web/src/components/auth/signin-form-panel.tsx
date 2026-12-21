'use client';

import Link from 'next/link';
import { LockOutlined, QuestionCircleOutlined } from '@ant-design/icons';
import { Alert, Button, Form, Input, Popover } from 'antd';
import { BrandLogo } from '@/components/shared/brand-logo';
import { useSignInForm, type SignInFormValues } from '@/hooks/use-signin-form';

export function SignInFormPanel() {
  const { submitting, errorMessage, sessionTimeoutNotice, dismissError, handleSubmit } =
    useSignInForm();

  return (
    <main className="flex w-full flex-col justify-between bg-white px-6 py-6 sm:px-10 lg:w-[51%]">
      <div className="flex items-center justify-end">
        <Popover
          placement="bottomRight"
          title="Sign-in Support"
          content={
            <div className="max-w-xs text-xs text-[#5F5F5F]">
              Docstor accounts are invitation-only and provisioned by your organisation
              administrator. Use Forgot password if your account is already activated.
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

      <div className="mx-auto my-auto w-full max-w-95 py-10">
        <div className="mb-7 text-center">
          <BrandLogo variant="auth" />
          <h2 className="mt-3 mb-1.5 text-[30px] font-bold leading-tight tracking-[-0.02em] text-[#1A1816]">
            Welcome back
          </h2>
          <p className="m-0 text-[14px] font-normal text-[#57534E]">
            Sign in to your Docstor workspace.
          </p>
        </div>

        {sessionTimeoutNotice && !errorMessage ? (
          <Alert
            className="mb-5"
            type="warning"
            showIcon
            title="Session timed out"
            description={sessionTimeoutNotice}
          />
        ) : null}

        {errorMessage ? (
          <Alert
            className="mb-5"
            type="error"
            showIcon
            closable
            onClose={dismissError}
            title="Sign-in error"
            description={errorMessage}
          />
        ) : null}

        <Form<SignInFormValues>
          layout="vertical"
          requiredMark={false}
          onFinish={(values) => void handleSubmit(values)}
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
            <Link
              href="/forgot-password"
              className="text-[12.5px] font-semibold text-[#764E01] hover:underline"
            >
              Forgot password?
            </Link>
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
              disabled={submitting}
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
          <div className="flex items-center justify-center gap-1.5 text-[12px] text-[#5C564E]">
            <LockOutlined />
            <span>Your organisation manages access and security.</span>
          </div>
        </div>
      </div>

      <footer className="flex items-center justify-between text-[12px] text-[#5C564E]">
        <span>© 2026 V1-DocStor</span>
        <span>Store. Control. Secure.</span>
      </footer>
    </main>
  );
}
