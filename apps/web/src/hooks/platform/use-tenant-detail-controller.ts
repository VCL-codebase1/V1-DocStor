'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import { App, Form } from 'antd';
import {
  usePlatformInvitations,
  usePlatformMutations,
  usePlatformTenant,
} from '@/hooks/platform/use-platform-api';
import { ApiRequestError } from '@/lib/api-client';

export interface EditTenantValues {
  displayName: string;
  legalName: string;
  countryCode: string;
  timezone: string;
  locale: string;
  storageQuotaGb: number;
  sessionTimeoutMinutes: number;
  defaultReviewCycleDays: number;
}

export interface InviteTenantAdminValues {
  displayName: string;
  email: string;
  message?: string;
}

export function useTenantDetailController() {
  const { message } = App.useApp();
  const params = useParams<{ tenantId: string }>();
  const tenantId = params.tenantId;

  const tenantQuery = usePlatformTenant(tenantId);
  const invitationsQuery = usePlatformInvitations({ tenantId, page: 1, pageSize: 20 });
  const {
    updateTenant,
    transitionTenantStatus,
    inviteTenantAdmin,
    resendInvitation,
    revokeInvitation,
  } = usePlatformMutations();

  const [lifecycleModal, setLifecycleModal] = useState<'suspend' | 'reactivate' | 'archive' | null>(
    null,
  );
  const [revokeInviteId, setRevokeInviteId] = useState<string | null>(null);
  const [stepUpOpen, setStepUpOpen] = useState(false);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteStep, setInviteStep] = useState(0);
  const [inviteConfirmed, setInviteConfirmed] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [draftInviteValues, setDraftInviteValues] = useState<Partial<InviteTenantAdminValues>>({});
  const [inviteForm] = Form.useForm<InviteTenantAdminValues>();
  const watchedInviteValues = Form.useWatch([], { form: inviteForm, preserve: true });

  const openInviteWizard = () => {
    const initial: InviteTenantAdminValues = { displayName: '', email: '', message: '' };
    inviteForm.setFieldsValue(initial);
    setDraftInviteValues(initial);
    setInviteStep(0);
    setInviteConfirmed(false);
    setInviteError(null);
    setInviteOpen(true);
  };

  const handleEditSave = async (values: EditTenantValues) => {
    try {
      await updateTenant.mutateAsync({ tenantId, payload: values });
      message.success('Tenant configuration updated.');
    } catch (err) {
      message.error(err instanceof ApiRequestError ? err.message : 'Update failed.');
    }
  };

  const handleLifecycleConfirm = async (reason: string) => {
    if (!lifecycleModal) return;
    try {
      await transitionTenantStatus.mutateAsync({ tenantId, action: lifecycleModal, reason });
      setLifecycleModal(null);
      message.success(`Tenant status transitioned (${lifecycleModal}).`);
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'STEP_UP_MFA_REQUIRED') {
        setStepUpOpen(true);
        return;
      }
      message.error(err instanceof ApiRequestError ? err.message : 'Action failed.');
    }
  };

  const handleValidateInviteStep = async (stepIdx: number): Promise<boolean> => {
    setInviteError(null);
    if (stepIdx === 0) {
      try {
        await inviteForm.validateFields(['displayName', 'email']);
        setDraftInviteValues(inviteForm.getFieldsValue(true) as InviteTenantAdminValues);
        return true;
      } catch {
        return false;
      }
    }
    return true;
  };

  const handleInviteSubmit = async () => {
    setInviteError(null);
    const values = inviteForm.getFieldsValue(true) as InviteTenantAdminValues;
    try {
      const res = await inviteTenantAdmin.mutateAsync({
        tenantId,
        payload: {
          displayName: values.displayName.trim(),
          email: values.email.trim().toLowerCase(),
          message: values.message?.trim() || undefined,
        },
      });
      setInviteOpen(false);
      if (res.deliveryStatus === 'sent' || res.deliveryStatus === 'reconciled_existing_user') {
        message.success('Tenant Administrator invitation dispatched.');
      } else {
        message.warning(
          `Invitation saved, but email status is "${res.deliveryStatus}": ${res.deliveryError ?? ''}`,
        );
      }
    } catch (err) {
      setInviteError(err instanceof ApiRequestError ? err.message : 'Unable to send invitation.');
    }
  };

  const handleResendInvitation = async (invitationId: string) => {
    try {
      const r = await resendInvitation.mutateAsync(invitationId);
      message.info(`Resend status: ${r.deliveryStatus}`);
    } catch (err) {
      message.error(err instanceof ApiRequestError ? err.message : 'Resend failed.');
    }
  };

  const handleConfirmRevokeInvitation = async (reason: string) => {
    if (!revokeInviteId) return;
    await revokeInvitation.mutateAsync({ invitationId: revokeInviteId, reason });
    setRevokeInviteId(null);
    message.success('Invitation revoked.');
  };

  const handleStepUpVerified = () => {
    setStepUpOpen(false);
    message.success('Step-up MFA verified. Retry your action now.');
  };

  const previewInviteValues: Partial<InviteTenantAdminValues> = {
    ...draftInviteValues,
    ...(watchedInviteValues ?? {}),
  };

  return {
    tenant: tenantQuery.data,
    isLoading: tenantQuery.isLoading,
    error: tenantQuery.error,
    invitations: invitationsQuery.data?.items ?? [],
    savingEdit: updateTenant.isPending,
    lifecycleModal,
    setLifecycleModal,
    transitioningStatus: transitionTenantStatus.isPending,
    revokeInviteId,
    setRevokeInviteId,
    revokingInvite: revokeInvitation.isPending,
    resendingInvite: resendInvitation.isPending,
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
    invitingAdmin: inviteTenantAdmin.isPending,
    openInviteWizard,
    handleEditSave,
    handleLifecycleConfirm,
    handleValidateInviteStep,
    handleInviteSubmit,
    handleResendInvitation,
    handleConfirmRevokeInvitation,
    handleStepUpVerified,
  };
}
