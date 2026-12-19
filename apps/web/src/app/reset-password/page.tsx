import { Suspense } from 'react';
import { Spin } from 'antd';
import { AuthFlowShell } from '@/components/auth/auth-flow-shell';
import { ResetPasswordView } from '@/components/auth/reset-password-view';

export default function ResetPasswordPage() {
  return (
    <AuthFlowShell
      title="Set a new password"
      subtitle="Create a strong password that satisfies V1-DocStor enterprise security standards."
    >
      <Suspense
        fallback={
          <div className="flex justify-center py-8">
            <Spin size="large" />
          </div>
        }
      >
        <ResetPasswordView />
      </Suspense>
    </AuthFlowShell>
  );
}
