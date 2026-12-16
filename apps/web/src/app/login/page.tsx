'use client';

import Link from 'next/link';
import { LockOutlined } from '@ant-design/icons';
import { Alert, Button, Card, Form, Input, Typography } from 'antd';
import { BRAND_COLORS } from '@/theme/brand-theme';

export default function LoginPreviewPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] p-4">
      <Card style={{ width: '100%', maxWidth: 420 }}>
        <div className="mb-6 text-center">
          <Typography.Title level={3} style={{ margin: 0, color: BRAND_COLORS.brownPrimary }}>
            V1-DocStor
          </Typography.Title>
          <Typography.Text type="secondary">
            Store. Control. Secure. Retrieve. Comply.
          </Typography.Text>
        </div>

        <Alert
          className="mb-5"
          type="warning"
          showIcon
          title="Authentication Not Yet Configured"
          description="Supabase Auth sign-in will be enabled in the next implementation stage. No mock or bypass authentication is active."
        />

        <Form layout="vertical" disabled>
          <Form.Item label="Work Email">
            <Input prefix={<LockOutlined />} placeholder="name@vcgl.example.com" />
          </Form.Item>
          <Form.Item label="Password">
            <Input.Password placeholder="••••••••••••" />
          </Form.Item>
          <Form.Item style={{ marginBottom: 12 }}>
            <Button type="primary" block disabled>
              Sign In (Pending Supabase Auth)
            </Button>
          </Form.Item>
        </Form>

        <div className="text-center">
          <Link href="/dashboard">
            <Button type="link">Return to Demonstration Workspace</Button>
          </Link>
        </div>
      </Card>
    </div>
  );
}
