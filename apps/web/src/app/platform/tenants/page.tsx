import { Suspense } from 'react';
import { Spin } from 'antd';
import { TenantsDirectoryView } from '@/components/platform/tenants/tenants-directory-view';

export default function PlatformTenantsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-12">
          <Spin size="large" />
        </div>
      }
    >
      <TenantsDirectoryView />
    </Suspense>
  );
}
