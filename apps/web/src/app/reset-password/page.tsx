import { AuthFlowShell } from '@/components/auth/auth-flow-shell';
import { ResetPasswordView } from '@/components/auth/reset-password-view';

export default function ResetPasswordPage() {
  return (
    <AuthFlowShell
      title="Set a new password"
      subtitle="Create a strong password that satisfies V1-DocStor enterprise security standards."
    >
      <ResetPasswordView />
    </AuthFlowShell>
  );
}
