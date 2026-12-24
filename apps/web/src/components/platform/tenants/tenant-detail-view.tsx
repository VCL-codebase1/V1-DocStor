'use client';

import Link from 'next/link';
import {
  CheckCircleOutlined,
  DeleteOutlined,
  PauseCircleOutlined,
  PlusOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import { Alert, Button, Col, Result, Row, Skeleton, Tag } from 'antd';
import { ReasonConfirmModal, TenantStatusTag } from '@/components/platform/platform-badges';
import { PlatformPageHeader } from '@/components/platform/platform-page-header';
import { StepUpMfaModal } from '@/components/platform/step-up-modal';
import { InviteTenantAdminWizard } from '@/components/platform/tenants/invite-tenant-admin-wizard';
import { TenantEditFormCard } from '@/components/platform/tenants/tenant-edit-form-card';
import { TenantGovernanceSummaryCard } from '@/components/platform/tenants/tenant-governance-summary-card';
import { TenantInvitationsCard } from '@/components/platform/tenants/tenant-invitations-card';
import { useTenantDetailController } from '@/hooks/platform/use-tenant-detail-controller';
import { BRAND_COLORS } from '@/theme/brand-theme';

export function TenantDetailView() {
  const {
    tenant,
    isLoading,
    error,
    invitationsQuery,
    savingEdit,
    lifecycleModal,
    setLifecycleModal,
    transitioningStatus,
    revokeInviteId,
    setRevokeInviteId,
    revokingInvite,
    resendingInvite,
    stepUpOpen,
    setStepUpOpen,
    inviteForm,
    inviteOpen,
    setInviteOpen,
    inviteStep,
    setInviteStep,
    inviteConfirmed,
    setInviteConfirmed,
    inviteError,
    previewInviteValues,
    invitingAdmin,
    openInviteWizard,
    handleEditSave,
    handleLifecycleConfirm,
    handleValidateInviteStep,
    handleInviteSubmit,
    handleResendInvitation,
    handleConfirmRevokeInvitation,
    handleStepUpVerified,
  } = useTenantDetailController();

  if (isLoading) {
    return <Skeleton active paragraph={{ rows: 8 }} />;
  }

  if (error || !tenant) {
    return (
      <Result
        status="404"
        title="Tenant not found"
        subTitle={error instanceof Error ? error.message : 'Unable to locate this tenant.'}
        extra={
          <Link href="/platform/tenants">
            <Button>Back to Tenants</Button>
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <PlatformPageHeader
        backHref="/platform/tenants"
        backLabel="All Tenants"
        title={tenant.displayName}
        subtitle={`${tenant.legalName} · Slug: ${tenant.slug}`}
        badges={
          <>
            <TenantStatusTag status={tenant.status} />
            {tenant.isDemoFixture ? <Tag>Synthetic Demo</Tag> : null}
          </>
        }
        actions={
          <>
            <Button icon={<PlusOutlined />} onClick={openInviteWizard}>
              Invite Tenant Admin
            </Button>
            {tenant.status === 'active' || tenant.status === 'provisioning' ? (
              <Button
                danger
                icon={<PauseCircleOutlined />}
                onClick={() => setLifecycleModal('suspend')}
              >
                Suspend
              </Button>
            ) : null}
            {tenant.status === 'suspended' ? (
              <Button
                type="primary"
                icon={<CheckCircleOutlined />}
                onClick={() => setLifecycleModal('reactivate')}
                style={{
                  backgroundColor: BRAND_COLORS.brownPrimary,
                  borderColor: BRAND_COLORS.brownPrimary,
                }}
              >
                Reactivate
              </Button>
            ) : null}
            {tenant.status !== 'archived' ? (
              <Button icon={<DeleteOutlined />} onClick={() => setLifecycleModal('archive')}>
                Archive
              </Button>
            ) : null}
          </>
        }
      />

      <Alert
        type="info"
        showIcon
        icon={<SafetyCertificateOutlined />}
        title="Customer Data Boundary"
        description="Platform management inspects tenant lifecycle metadata, storage quotas, and administrator invitations only. Tenant documents and internal records remain strictly inaccessible."
      />

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={10}>
          <TenantGovernanceSummaryCard tenant={tenant} />
        </Col>
        <Col xs={24} lg={14}>
          <TenantEditFormCard tenant={tenant} saving={savingEdit} onSave={handleEditSave} />
        </Col>
      </Row>

      <TenantInvitationsCard
        query={invitationsQuery}
        resending={resendingInvite}
        onResend={(id) => void handleResendInvitation(id)}
        onRequestRevoke={setRevokeInviteId}
      />

      <ReasonConfirmModal
        open={lifecycleModal !== null}
        title={`${lifecycleModal === 'suspend' ? 'Suspend' : lifecycleModal === 'reactivate' ? 'Reactivate' : 'Archive'} tenant`}
        description={`Confirm lifecycle change for ${tenant.displayName}. This sensitive governance action requires an audit reason and fresh MFA verification.`}
        confirmLabel={
          lifecycleModal === 'suspend'
            ? 'Suspend tenant'
            : lifecycleModal === 'reactivate'
              ? 'Reactivate tenant'
              : 'Archive tenant'
        }
        danger={lifecycleModal === 'suspend' || lifecycleModal === 'archive'}
        loading={transitioningStatus}
        onCancel={() => setLifecycleModal(null)}
        onConfirm={handleLifecycleConfirm}
      />

      <ReasonConfirmModal
        open={revokeInviteId !== null}
        title="Revoke tenant invitation"
        description="Revoking a pending invitation immediately blocks the recipient from onboarding with this invitation."
        confirmLabel="Revoke invitation"
        danger
        loading={revokingInvite}
        onCancel={() => setRevokeInviteId(null)}
        onConfirm={handleConfirmRevokeInvitation}
      />

      <InviteTenantAdminWizard
        tenantName={tenant.displayName}
        form={inviteForm}
        open={inviteOpen}
        step={inviteStep}
        confirmed={inviteConfirmed}
        error={inviteError}
        submitting={invitingAdmin}
        previewValues={previewInviteValues}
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
