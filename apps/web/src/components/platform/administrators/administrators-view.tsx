'use client';

import { SafetyCertificateOutlined, UserAddOutlined } from '@ant-design/icons';
import { Alert, Button, Card, Select } from 'antd';
import { AdministratorDetailDrawer } from '@/components/platform/administrators/administrator-detail-drawer';
import { AdministratorsTable } from '@/components/platform/administrators/administrators-table';
import { InvitePlatformAdminWizard } from '@/components/platform/administrators/invite-platform-admin-wizard';
import { ReasonConfirmModal } from '@/components/platform/platform-badges';
import { PlatformFilterBar } from '@/components/platform/platform-filter-bar';
import { PlatformPageHeader } from '@/components/platform/platform-page-header';
import { StepUpMfaModal } from '@/components/platform/step-up-modal';
import { useAdministratorsController } from '@/hooks/platform/use-administrators-controller';
import { BRAND_COLORS } from '@/theme/brand-theme';

export function AdministratorsView() {
  const {
    page,
    pageSize,
    setPage,
    setPageSize,
    search,
    handleSearchChange,
    statusFilter,
    handleStatusChange,
    items,
    total,
    query,
    selectedAdmin,
    setSelectedAdmin,
    actionTarget,
    setActionTarget,
    transitioning,
    stepUpOpen,
    setStepUpOpen,
    form,
    inviteOpen,
    setInviteOpen,
    inviteStep,
    setInviteStep,
    inviteConfirmed,
    setInviteConfirmed,
    inviteError,
    inviting,
    previewValues,
    openInviteWizard,
    handleValidateInviteStep,
    handleInviteSubmit,
    handleActionConfirm,
    handleStepUpVerified,
  } = useAdministratorsController();

  return (
    <div className="space-y-5">
      <PlatformPageHeader
        refresh={[query]}
        title="Platform Administrators"
        subtitle="Govern Platform Super Administrator assignments, MFA posture, and last-administrator safeguards."
        actions={
          <Button
            type="primary"
            size="large"
            icon={<UserAddOutlined />}
            onClick={openInviteWizard}
            style={{
              backgroundColor: BRAND_COLORS.brownPrimary,
              borderColor: BRAND_COLORS.brownPrimary,
            }}
          >
            Invite Platform Admin
          </Button>
        }
      />

      <Alert
        type="warning"
        showIcon
        icon={<SafetyCertificateOutlined />}
        title="Mandatory Privilege Safeguards"
        description="Only Platform Super Administrator is active; Support Admin and Security Auditor remain reserved with zero permissions. The last active Platform Super Administrator cannot be suspended or revoked."
      />

      <Card className="border-[#E8E4DD]">
        <PlatformFilterBar
          searchValue={search}
          searchPlaceholder="Search by display name"
          onSearchChange={handleSearchChange}
        >
          <Select
            allowClear
            placeholder="Assignment status"
            className="w-44"
            value={statusFilter}
            onChange={handleStatusChange}
            options={[
              { value: 'active', label: 'Active' },
              { value: 'suspended', label: 'Suspended' },
              { value: 'revoked', label: 'Revoked' },
            ]}
          />
        </PlatformFilterBar>

        <AdministratorsTable
          items={items}
          loading={query.isLoading}
          page={page}
          pageSize={pageSize}
          total={total}
          onPageChange={(nextPage, nextSize) => {
            setPage(nextPage);
            setPageSize(nextSize);
          }}
          onSelect={setSelectedAdmin}
          onAction={(admin, action) => setActionTarget({ admin, action })}
        />
      </Card>

      <AdministratorDetailDrawer
        admin={selectedAdmin}
        onClose={() => setSelectedAdmin(null)}
        onAction={(admin, action) => setActionTarget({ admin, action })}
      />

      <ReasonConfirmModal
        open={actionTarget !== null}
        title={`${actionTarget?.action === 'suspend' ? 'Suspend' : actionTarget?.action === 'reactivate' ? 'Reactivate' : 'Revoke'} Platform Administrator`}
        description={`Confirm ${actionTarget?.action} for ${actionTarget?.admin.displayName ?? ''}. This requires fresh AAL2 step-up verification and is immutably audited.`}
        confirmLabel={`Confirm ${actionTarget?.action ?? ''}`}
        danger={actionTarget?.action !== 'reactivate'}
        loading={transitioning}
        onCancel={() => setActionTarget(null)}
        onConfirm={handleActionConfirm}
      />

      <InvitePlatformAdminWizard
        form={form}
        open={inviteOpen}
        step={inviteStep}
        confirmed={inviteConfirmed}
        error={inviteError}
        submitting={inviting}
        previewValues={previewValues}
        onStepChange={setInviteStep}
        onConfirmedChange={setInviteConfirmed}
        onValidateStep={handleValidateInviteStep}
        onCancel={() => setInviteOpen(false)}
        onSubmit={handleInviteSubmit}
      />

      <StepUpMfaModal
        open={stepUpOpen}
        onCancel={() => setStepUpOpen(false)}
        onVerified={handleStepUpVerified}
      />
    </div>
  );
}
