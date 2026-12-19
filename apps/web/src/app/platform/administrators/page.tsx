import { Suspense } from 'react';
import { Spin } from 'antd';
import { AdministratorsView } from '@/components/platform/administrators/administrators-view';

export default function PlatformAdministratorsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-12">
          <Spin size="large" />
        </div>
      }
    >
      <AdministratorsView />
    </Suspense>
  );
}
