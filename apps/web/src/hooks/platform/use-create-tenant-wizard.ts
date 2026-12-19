'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { App, Form } from 'antd';
import type { CreateTenantInput } from '@v1-docstor/contracts';
import { usePlatformMutations, usePlatformSettings } from '@/hooks/platform/use-platform-api';
import { ApiRequestError } from '@/lib/api-client';
import { BRAND_COLORS } from '@/theme/brand-theme';

export interface TenantWizardValues {
  displayName: string;
  legalName: string;
  slug: string;
  tenantType: CreateTenantInput['tenantType'];
  countryCode: string;
  timezone: string;
  locale: string;
  storageQuotaGb: number;
  mfaRequired: boolean;
  sessionTimeoutMinutes: number;
  defaultReviewCycleDays: number;
  includeInitialAdmin: boolean;
  initialAdminName?: string;
  initialAdminEmail?: string;
  initialAdminMessage?: string;
}

function slugifyName(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function useCreateTenantWizard() {
  const { message } = App.useApp();
  const searchParams = useSearchParams();

  const [wizardOpen, setWizardOpen] = useState(() => searchParams.get('create') === '1');
  const [wizardStep, setWizardStep] = useState(0);
  const [confirmed, setConfirmed] = useState(false);
  const [slugTouched, setSlugTouched] = useState(false);
  const [wizardError, setWizardError] = useState<string | null>(null);
  const [draftValues, setDraftValues] = useState<Partial<TenantWizardValues>>({});
  const [form] = Form.useForm<TenantWizardValues>();

  const includeInitialAdmin =
    Form.useWatch('includeInitialAdmin', { form, preserve: true }) ?? true;
  const watchedValues = Form.useWatch([], { form, preserve: true });

  const { data: settings } = usePlatformSettings();
  const { createTenant } = usePlatformMutations();

  const openWizard = () => {
    setWizardError(null);
    setWizardStep(0);
    setConfirmed(false);
    setSlugTouched(false);
    const initial: TenantWizardValues = {
      displayName: '',
      legalName: '',
      slug: '',
      tenantType: 'enterprise',
      countryCode: 'NG',
      timezone: 'Africa/Lagos',
      locale: 'en-GB',
      storageQuotaGb: settings?.defaultTenantQuotaGb ?? 50,
      mfaRequired: true,
      sessionTimeoutMinutes: 480,
      defaultReviewCycleDays: 365,
      includeInitialAdmin: true,
      initialAdminName: '',
      initialAdminEmail: '',
      initialAdminMessage: '',
    };
    form.setFieldsValue(initial);
    setDraftValues(initial);
    setWizardOpen(true);
  };

  const handleDisplayNameChange = (value: string) => {
    if (!slugTouched) {
      form.setFieldValue('slug', slugifyName(value));
    }
  };

  const handleValidateStep = async (stepIndex: number): Promise<boolean> => {
    setWizardError(null);
    try {
      if (stepIndex === 0) {
        await form.validateFields(['displayName', 'legalName', 'slug', 'tenantType']);
      } else if (stepIndex === 1) {
        await form.validateFields(['countryCode', 'timezone', 'locale', 'storageQuotaGb']);
      } else if (stepIndex === 2) {
        const fields: Array<keyof TenantWizardValues> = [
          'sessionTimeoutMinutes',
          'defaultReviewCycleDays',
        ];
        if (form.getFieldValue('includeInitialAdmin')) {
          fields.push('initialAdminName', 'initialAdminEmail');
        }
        await form.validateFields(fields);
      }
      setDraftValues(form.getFieldsValue(true) as TenantWizardValues);
      return true;
    } catch {
      return false;
    }
  };

  const handleSubmit = async () => {
    setWizardError(null);
    const values = form.getFieldsValue(true) as TenantWizardValues;
    const payload: CreateTenantInput = {
      displayName: values.displayName.trim(),
      legalName: values.legalName.trim(),
      slug: values.slug.trim().toLowerCase(),
      tenantType: values.tenantType,
      countryCode: values.countryCode.trim().toUpperCase(),
      timezone: values.timezone.trim(),
      locale: values.locale.trim(),
      storageQuotaGb: Number(values.storageQuotaGb ?? 50),
      mfaRequired: Boolean(values.mfaRequired),
      sessionTimeoutMinutes: Number(values.sessionTimeoutMinutes ?? 480),
      defaultReviewCycleDays: Number(values.defaultReviewCycleDays ?? 365),
      primaryBrandColor: BRAND_COLORS.brownPrimary,
      secondaryBrandColor: BRAND_COLORS.sunsetYellow,
      ...(values.includeInitialAdmin && values.initialAdminEmail
        ? {
            initialAdmin: {
              email: values.initialAdminEmail.trim().toLowerCase(),
              displayName: (values.initialAdminName ?? '').trim(),
              message: values.initialAdminMessage?.trim() || undefined,
            },
          }
        : {}),
    };

    try {
      const result = await createTenant.mutateAsync(payload);
      setWizardOpen(false);
      if (result.initialInvitation) {
        if (
          result.initialInvitation.deliveryStatus === 'sent' ||
          result.initialInvitation.deliveryStatus === 'reconciled_existing_user'
        ) {
          message.success(
            `Tenant "${result.tenant.displayName}" provisioned and administrator invitation sent.`,
          );
        } else {
          message.warning(
            `Tenant "${result.tenant.displayName}" provisioned, but invitation email status is "${result.initialInvitation.deliveryStatus}": ${result.initialInvitation.deliveryError ?? 'Retry from Invitations.'}`,
          );
        }
      } else {
        message.success(`Tenant "${result.tenant.displayName}" provisioned.`);
      }
    } catch (err) {
      setWizardError(
        err instanceof ApiRequestError ? err.message : 'Unable to provision tenant right now.',
      );
    }
  };

  const reviewValues: Partial<TenantWizardValues> = {
    ...draftValues,
    ...(watchedValues ?? {}),
  };

  return {
    form,
    wizardOpen,
    setWizardOpen,
    wizardStep,
    setWizardStep,
    confirmed,
    setConfirmed,
    setSlugTouched,
    wizardError,
    includeInitialAdmin,
    reviewValues,
    submitting: createTenant.isPending,
    openWizard,
    handleDisplayNameChange,
    handleValidateStep,
    handleSubmit,
  };
}
