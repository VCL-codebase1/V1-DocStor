'use client';

import { Card, Select } from 'antd';
import { INVITATION_SCOPES, INVITATION_STATUSES } from '@v1-docstor/contracts';
import { InvitationsTable } from '@/components/platform/invitations/invitations-table';
import { ReasonConfirmModal } from '@/components/platform/platform-badges';
import { PlatformFilterBar } from '@/components/platform/platform-filter-bar';
import { PlatformPageHeader } from '@/components/platform/platform-page-header';
import { useInvitationsController } from '@/hooks/platform/use-invitations-controller';

export function InvitationsView() {
  const {
    page,
    pageSize,
    setPage,
    setPageSize,
    search,
    handleSearchChange,
    scope,
    handleScopeChange,
    status,
    handleStatusChange,
    revokeId,
    setRevokeId,
    items,
    total,
    query,
    resending,
    revoking,
    handleResend,
    handleConfirmRevoke,
  } = useInvitationsController();

  return (
    <div className="space-y-5">
      <PlatformPageHeader
        refresh={[query]}
        title="Onboarding Invitations"
        subtitle="Monitor single-use platform and tenant administrator invitations, separating email delivery from account acceptance."
      />

      <Card className="border-[#E8E4DD]">
        <PlatformFilterBar
          searchValue={search}
          searchPlaceholder="Search by email or name"
          onSearchChange={handleSearchChange}
        >
          <Select
            allowClear
            placeholder="Scope"
            className="w-40"
            value={scope}
            onChange={handleScopeChange}
            options={INVITATION_SCOPES.map((s) => ({
              value: s,
              label: s === 'platform' ? 'Platform Admin' : 'Tenant Admin',
            }))}
          />
          <Select
            allowClear
            placeholder="Acceptance status"
            className="w-44"
            value={status}
            onChange={handleStatusChange}
            options={INVITATION_STATUSES.map((s) => ({ value: s, label: s }))}
          />
        </PlatformFilterBar>

        <InvitationsTable
          items={items}
          loading={query.isLoading}
          page={page}
          pageSize={pageSize}
          total={total}
          resending={resending}
          onPageChange={(nextPage, nextSize) => {
            setPage(nextPage);
            setPageSize(nextSize);
          }}
          onResend={(id) => void handleResend(id)}
          onRequestRevoke={setRevokeId}
        />
      </Card>

      <ReasonConfirmModal
        open={revokeId !== null}
        title="Revoke pending invitation"
        description="Revoking prevents future onboarding with this invitation. Provide an audit reason."
        confirmLabel="Revoke invitation"
        danger
        loading={revoking}
        onCancel={() => setRevokeId(null)}
        onConfirm={handleConfirmRevoke}
      />
    </div>
  );
}
