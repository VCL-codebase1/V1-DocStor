'use client';

import { CheckCircleOutlined, PauseCircleOutlined, StopOutlined } from '@ant-design/icons';
import { Button, Descriptions, Drawer } from 'antd';
import type { PlatformAdminItem } from '@v1-docstor/contracts';
import { AdminStatusTag, formatUtcTimestamp } from '@/components/platform/platform-badges';
import { BRAND_COLORS } from '@/theme/brand-theme';

interface AdministratorDetailDrawerProps {
  admin: PlatformAdminItem | null;
  onClose: () => void;
  onAction: (admin: PlatformAdminItem, action: 'suspend' | 'reactivate' | 'revoke') => void;
}

export function AdministratorDetailDrawer({
  admin,
  onClose,
  onAction,
}: AdministratorDetailDrawerProps) {
  return (
    <Drawer
      open={admin !== null}
      onClose={onClose}
      title={admin?.displayName ?? 'Administrator Details'}
      width={480}
    >
      {admin ? (
        <div className="space-y-4">
          <Descriptions column={1} bordered size="small">
            <Descriptions.Item label="Email">{admin.email ?? 'Unavailable'}</Descriptions.Item>
            <Descriptions.Item label="Platform Role">
              <code>{admin.platformRole}</code>
            </Descriptions.Item>
            <Descriptions.Item label="Assignment Status">
              <AdminStatusTag status={admin.assignmentStatus} />
            </Descriptions.Item>
            <Descriptions.Item label="Account Status">{admin.accountStatus}</Descriptions.Item>
            <Descriptions.Item label="TOTP MFA">
              {admin.mfaEnrolled === true ? 'Enrolled & verified' : 'Pending / Unverified'}
            </Descriptions.Item>
            <Descriptions.Item label="Granted">
              {formatUtcTimestamp(admin.grantedAt)}
            </Descriptions.Item>
            <Descriptions.Item label="Last Sign-In">
              {formatUtcTimestamp(admin.lastLoginAt)}
            </Descriptions.Item>
            {admin.revocationReason ? (
              <Descriptions.Item label="Revocation Reason">
                {admin.revocationReason}
              </Descriptions.Item>
            ) : null}
          </Descriptions>

          {admin.assignmentStatus !== 'revoked' ? (
            <div className="flex flex-wrap gap-2 pt-2">
              {admin.assignmentStatus === 'active' ? (
                <Button icon={<PauseCircleOutlined />} onClick={() => onAction(admin, 'suspend')}>
                  Suspend assignment
                </Button>
              ) : (
                <Button
                  type="primary"
                  icon={<CheckCircleOutlined />}
                  onClick={() => onAction(admin, 'reactivate')}
                  style={{ backgroundColor: BRAND_COLORS.brownPrimary }}
                >
                  Reactivate assignment
                </Button>
              )}
              <Button danger icon={<StopOutlined />} onClick={() => onAction(admin, 'revoke')}>
                Revoke assignment
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </Drawer>
  );
}
