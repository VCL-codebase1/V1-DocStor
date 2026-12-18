import { Suspense } from 'react';
import { Spin } from 'antd';
import { AuthFlowShell } from '@/components/auth/auth-flow-shell';
import { MfaEnrolView } from '@/components/auth/mfa-enrol-view';

export default function MfaEnrolPage() {
  return (
    <AuthFlowShell
      title="Set up multi-factor authentication"
      subtitle="Scan the QR code using an authenticator app to protect your account."
    >
      <Suspense
        fallback={
          <div className="flex justify-center py-8">
            <Spin size="large" />
          </div>
        }
      >
        <MfaEnrolView />
      </Suspense>
    </AuthFlowShell>
  );
}
