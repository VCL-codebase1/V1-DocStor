import { AuthFlowShell } from '@/components/auth/auth-flow-shell';
import { ForgotPasswordView } from '@/components/auth/forgot-password-view';

export default function ForgotPasswordPage() {
  return (
    <AuthFlowShell
      title="Reset your password"
      subtitle="Enter your work email and, if an active account matches, recovery instructions will be sent."
    >
      <ForgotPasswordView />
    </AuthFlowShell>
  );
}
