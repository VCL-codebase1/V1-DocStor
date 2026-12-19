import { Suspense } from 'react';
import { SignInBrandPanel } from '@/components/auth/signin-brand-panel';
import { SignInFormPanel } from '@/components/auth/signin-form-panel';

export default function LoginPage() {
  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      <SignInBrandPanel />
      <Suspense fallback={<main className="w-full bg-white lg:w-[51%]" />}>
        <SignInFormPanel />
      </Suspense>
    </div>
  );
}
