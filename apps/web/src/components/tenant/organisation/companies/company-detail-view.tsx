'use client';

import Link from 'next/link';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { Button, Card, Descriptions } from 'antd';
import { StepUpMfaModal } from '@/components/platform/step-up-modal';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState, LoadingState } from '@/components/shared/state-feedback';
import { CompanyEditCard } from '@/components/tenant/organisation/companies/company-edit-card';
import { formatDateShort, OrgStatusTag } from '@/components/tenant/shared/tenant-badges';
import { useCompanyDetail } from '@/hooks/tenant/use-companies';

export function CompanyDetailView({ companyId }: { companyId: string }) {
  const vm = useCompanyDetail(companyId);

  if (vm.query.isLoading) return <LoadingState rows={6} />;
  if (vm.query.isError || !vm.query.data)
    return <ErrorState onRetry={() => void vm.query.refetch()} />;

  const c = vm.query.data;

  return (
    <div className="space-y-4">
      <Link
        href="/organisation/companies"
        className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#764E01]"
      >
        <ArrowLeftOutlined /> Back to companies
      </Link>

      <PageHeader
        title={c.displayName}
        description={`${c.companyCode} · ${c.legalName}`}
        actions={
          vm.canUpdate && c.status !== 'archived' ? (
            <Button type="primary" onClick={() => vm.setEditing((v) => !v)}>
              {vm.editing ? 'Cancel editing' : 'Edit company'}
            </Button>
          ) : null
        }
      />

      <Card className="border-[#E8E4DD]">
        <Descriptions bordered column={{ xs: 1, md: 2 }} size="small">
          <Descriptions.Item label="Status">
            <OrgStatusTag status={c.status} />
          </Descriptions.Item>
          <Descriptions.Item label="Company Type">
            {c.companyType.replace(/_/g, ' ')}
          </Descriptions.Item>
          <Descriptions.Item label="Parent Company">
            {c.parentCompanyName ?? 'Root entity'}
          </Descriptions.Item>
          <Descriptions.Item label="Jurisdiction">
            {c.countryCode} · {c.timezone}
          </Descriptions.Item>
          <Descriptions.Item label="Departments">{c.departmentCount}</Descriptions.Item>
          <Descriptions.Item label="Branches">{c.branchCount}</Descriptions.Item>
          <Descriptions.Item label="Active Members">{c.activeMemberCount}</Descriptions.Item>
          <Descriptions.Item label="Created">{formatDateShort(c.createdAt)}</Descriptions.Item>
          <Descriptions.Item label="Description" span={2}>
            {c.description ?? '—'}
          </Descriptions.Item>
        </Descriptions>
      </Card>

      {vm.editing ? (
        <CompanyEditCard
          company={c}
          allCompanies={vm.allCompanies}
          saving={vm.updateMutation.isPending}
          onSubmit={(vals) => vm.updateMutation.mutate(vals)}
        />
      ) : null}

      <StepUpMfaModal
        open={vm.stepUpOpen}
        onCancel={() => vm.setStepUpOpen(false)}
        onVerified={() => vm.setStepUpOpen(false)}
      />
    </div>
  );
}
