import { Suspense } from 'react';
import { Spin } from 'antd';
import { AuthFlowShell } from '@/components/auth/auth-flow-shell';
import { SelectWorkspaceView } from '@/components/auth/select-workspace-view';

export default function SelectWorkspacePage() {
  return (
    <AuthFlowShell
      title="Select your workspace"
      subtitle="Choose an authorised tenant workspace or the Platform Operations Console."
      maxWidth={540}
    >
      <Suspense
        fallback={
          <div className="flex justify-center py-8">
            <Spin size="large" />
          </div>
        }
      >
        <SelectWorkspaceView />
      </Suspense>
    </AuthFlowShell>
  );
}
