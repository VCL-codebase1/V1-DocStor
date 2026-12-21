'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import type { UpdateTenantSettingsInput } from '@v1-docstor/contracts';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import { fetchTenantSettings, updateTenantSettings } from '@/lib/tenant-api-client';

export function useTenantSettings() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const api = useTenantApi();
  const { tenantId, userProfileId, hasPermission, getAccessToken, handleApiError } = api;

  const canEdit = hasPermission('tenant:configure');

  const query = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'settings'],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchTenantSettings(token, tenantId!);
    },
  });

  const mutation = useMutation({
    mutationFn: async (values: UpdateTenantSettingsInput) => {
      const token = await getAccessToken();
      return updateTenantSettings(token, tenantId!, values);
    },
    onSuccess: () => {
      message.success('Tenant settings saved and marked reviewed.');
      void queryClient.invalidateQueries({ queryKey: ['tenant', tenantId] });
      void queryClient.invalidateQueries({ queryKey: ['auth-session-context'] });
    },
    onError: (err) => handleApiError(err, 'Unable to update tenant settings.'),
  });

  return {
    ...api,
    canEdit,
    query,
    mutation,
  };
}
