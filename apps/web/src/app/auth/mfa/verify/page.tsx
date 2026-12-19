import { Suspense } from 'react';
import { Spin } from 'antd';
import { AuthFlowShell } from '@/components/auth/auth-flow-shell';
import { MfaVerifyView } from '@/components/auth/mfa-verify-view';

export default function MfaVerifyPage() {
  return (
    <AuthFlowShell
      title="Two-step verification"
      subtitle="Enter the verification code from your authenticator app to continue."
    >
      <Suspense
        fallback={
          <div className="flex justify-center py-8">
            <Spin size="large" />
          </div>
        }
      >
        <MfaVerifyView />
      </Suspense>
    </AuthFlowShell>
  );
}
