import { Suspense } from 'react';
import { Spin } from 'antd';
import { ActivateAccountView } from '@/components/auth/activate-account-view';
import { AuthFlowShell } from '@/components/auth/auth-flow-shell';

export default function ActivateAccountPage() {
  return (
    <AuthFlowShell
      title="Activate your account"
      subtitle="Verify your identity, set your password, and complete account activation."
    >
      <Suspense
        fallback={
          <div className="flex justify-center py-8">
            <Spin size="large" />
          </div>
        }
      >
        <ActivateAccountView />
      </Suspense>
    </AuthFlowShell>
  );
}
