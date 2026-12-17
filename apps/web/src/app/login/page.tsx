import { SignInBrandPanel } from '@/components/auth/signin-brand-panel';
import { SignInFormPanel } from '@/components/auth/signin-form-panel';

export default function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      <SignInBrandPanel />
      <SignInFormPanel />
    </div>
  );
}
