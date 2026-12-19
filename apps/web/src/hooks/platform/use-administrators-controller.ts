'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { App, Form } from 'antd';
import type { PlatformAdminItem } from '@v1-docstor/contracts';
import { usePlatformAdministrators, usePlatformMutations } from '@/hooks/platform/use-platform-api';
import { ApiRequestError } from '@/lib/api-client';

export interface InviteAdminFormValues {
  firstName?: string;
  lastName?: string;
  displayName: string;
  email: string;
  platformRole: 'platform_super_admin';
  message?: string;
}

export function useAdministratorsController() {
  const { message } = App.useApp();
  const searchParams = useSearchParams();

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string | undefined>(undefined);

  const [selectedAdmin, setSelectedAdmin] = useState<PlatformAdminItem | null>(null);
  const [actionTarget, setActionTarget] = useState<{
    admin: PlatformAdminItem;
    action: 'suspend' | 'reactivate' | 'revoke';
  } | null>(null);
  const [stepUpOpen, setStepUpOpen] = useState(false);

  const [inviteOpen, setInviteOpen] = useState(() => searchParams.get('invite') === '1');
  const [inviteStep, setInviteStep] = useState(0);
  const [inviteConfirmed, setInviteConfirmed] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [draftValues, setDraftValues] = useState<Partial<InviteAdminFormValues>>({
    platformRole: 'platform_super_admin',
  });
  const [form] = Form.useForm<InviteAdminFormValues>();
  const watchedValues = Form.useWatch([], { form, preserve: true });

  const query = usePlatformAdministrators({
    page,
    pageSize,
    search: search.trim() || undefined,
    status: statusFilter as 'active' | 'suspended' | 'revoked' | 'expired' | undefined,
  });
  const { invitePlatformAdmin, transitionAdmin } = usePlatformMutations();

  const handleSearchChange = (value: string) => {
    setSearch(value);
    setPage(1);
  };

  const handleStatusChange = (value: string | undefined) => {
    setStatusFilter(value);
    setPage(1);
  };

  const openInviteWizard = () => {
    const initial: InviteAdminFormValues = {
      firstName: '',
      lastName: '',
      displayName: '',
      email: '',
      platformRole: 'platform_super_admin',
      message: '',
    };
    form.setFieldsValue(initial);
    setDraftValues(initial);
    setInviteStep(0);
    setInviteConfirmed(false);
    setInviteError(null);
    setInviteOpen(true);
  };

  const handleValidateInviteStep = async (stepIdx: number): Promise<boolean> => {
    setInviteError(null);
    if (stepIdx === 0) {
      try {
        await form.validateFields(['displayName', 'email', 'platformRole']);
        setDraftValues(form.getFieldsValue(true) as InviteAdminFormValues);
        return true;
      } catch {
        return false;
      }
    }
    return true;
  };

  const handleInviteSubmit = async () => {
    setInviteError(null);
    const values = form.getFieldsValue(true) as InviteAdminFormValues;
    try {
      const res = await invitePlatformAdmin.mutateAsync({
        email: values.email.trim().toLowerCase(),
        displayName: values.displayName.trim(),
        firstName: values.firstName?.trim() || undefined,
        lastName: values.lastName?.trim() || undefined,
        platformRole: 'platform_super_admin',
        message: values.message?.trim() || undefined,
      });
      setInviteOpen(false);
      if (res.deliveryStatus === 'sent' || res.deliveryStatus === 'reconciled_existing_user') {
        message.success('Platform Super Administrator invitation sent.');
      } else {
        message.warning(
          `Platform invitation recorded, but email delivery status is "${res.deliveryStatus}": ${res.deliveryError ?? ''}`,
        );
      }
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'STEP_UP_MFA_REQUIRED') {
        setStepUpOpen(true);
        return;
      }
      setInviteError(err instanceof ApiRequestError ? err.message : 'Unable to send invitation.');
    }
  };

  const handleActionConfirm = async (reason: string) => {
    if (!actionTarget) return;
    try {
      await transitionAdmin.mutateAsync({
        assignmentId: actionTarget.admin.assignmentId,
        action: actionTarget.action,
        reason,
      });
      setActionTarget(null);
      setSelectedAdmin(null);
      message.success(`Administrator assignment ${actionTarget.action}ed.`);
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'STEP_UP_MFA_REQUIRED') {
        setStepUpOpen(true);
        return;
      }
      message.error(err instanceof ApiRequestError ? err.message : 'Operation denied.');
    }
  };

  const handleStepUpVerified = () => {
    setStepUpOpen(false);
    message.success('Step-up MFA verified. Retry your action now.');
  };

  const previewValues: Partial<InviteAdminFormValues> = {
    ...draftValues,
    ...(watchedValues ?? {}),
  };

  return {
    page,
    pageSize,
    setPage,
    setPageSize,
    search,
    handleSearchChange,
    statusFilter,
    handleStatusChange,
    items: query.data?.items ?? [],
    total: query.data?.total ?? 0,
    isLoading: query.isLoading,
    selectedAdmin,
    setSelectedAdmin,
    actionTarget,
    setActionTarget,
    transitioning: transitionAdmin.isPending,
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
    inviting: invitePlatformAdmin.isPending,
    previewValues,
    openInviteWizard,
    handleValidateInviteStep,
    handleInviteSubmit,
    handleActionConfirm,
    handleStepUpVerified,
  };
}
