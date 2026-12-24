'use client';

import { Form, Input } from 'antd';
import { requireBrowserAccessToken } from '@/hooks/platform/use-platform-api';
import { useAuthSession } from '@/hooks/use-auth-session';
import { apiFetch } from '@/lib/api-client';

interface InvitationEmailFieldProps {
  name: 'email' | 'initialAdminEmail';
  label: string;
  placeholder: string;
  size?: 'large';
  scope: 'platform' | 'tenant';
}

export function InvitationEmailField({
  name,
  label,
  placeholder,
  size,
  scope,
}: InvitationEmailFieldProps) {
  const { userContext } = useAuthSession();
  const workspace = userContext?.activeWorkspace;
  const tenantId =
    scope === 'tenant' && workspace?.workspaceType === 'tenant' ? workspace.tenantId : undefined;

  const validateAvailability = async (_rule: unknown, value: string) => {
    const path =
      scope === 'platform' ? '/platform/invitations/check-email' : '/invitations/check-email';
    let available: boolean;
    try {
      if (scope === 'tenant' && !tenantId) throw new Error('Workspace unavailable');
      const result = await apiFetch<{ available: boolean }>(
        path,
        await requireBrowserAccessToken(),
        {
          method: 'POST',
          workspaceScope: scope,
          tenantId,
          body: { email: value.trim().toLowerCase() },
        },
      );
      available = result.available;
    } catch {
      throw new Error('Unable to check this email right now. Try again before continuing.');
    }
    if (!available)
      throw new Error(
        'This email is already associated with an account or pending invitation. Use a different email.',
      );
  };

  return (
    <Form.Item
      name={name}
      label={label}
      validateFirst
      validateDebounce={400}
      hasFeedback
      normalize={(value: string) => value.trim()}
      rules={[
        { required: true, message: 'Enter a work email address.' },
        { type: 'email', max: 254, message: 'Enter a valid email address.' },
        { validator: validateAvailability },
      ]}
    >
      <Input size={size} placeholder={placeholder} />
    </Form.Item>
  );
}
