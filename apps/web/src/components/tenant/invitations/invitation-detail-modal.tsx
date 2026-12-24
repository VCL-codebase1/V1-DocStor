'use client';

import { Alert, Descriptions, Modal, Space, Tag } from 'antd';
import type { TenantInvitationItem } from '@v1-docstor/contracts';
import {
  DeliveryStatusTag,
  formatDateShort,
  OrgStatusTag,
} from '@/components/tenant/shared/tenant-badges';

interface InvitationDetailModalProps {
  invitation: TenantInvitationItem | null;
  onClose: () => void;
}

export function InvitationDetailModal({ invitation, onClose }: InvitationDetailModalProps) {
  return (
    <Modal
      open={invitation !== null}
      onCancel={onClose}
      footer={null}
      mask={{ closable: false }}
      keyboard={false}
      width={620}
      title="Invitation details"
    >
      {invitation ? (
        <div className="space-y-4">
          {invitation.deliveryError ? (
            <Alert type="warning" showIcon title={invitation.deliveryError} />
          ) : null}
          <Descriptions column={1} size="small" bordered>
            <Descriptions.Item label="Recipient">
              {invitation.invitedDisplayName ?? '—'} ({invitation.email})
            </Descriptions.Item>
            <Descriptions.Item label="Membership type">
              {invitation.membershipType.replace(/_/g, ' ')}
            </Descriptions.Item>
            <Descriptions.Item label="Status">
              <OrgStatusTag status={invitation.status} />
            </Descriptions.Item>
            <Descriptions.Item label="Email delivery">
              <DeliveryStatusTag status={invitation.deliveryStatus} /> (
              {invitation.deliveryAttempts} attempt{invitation.deliveryAttempts === 1 ? '' : 's'})
            </Descriptions.Item>
            <Descriptions.Item label="Invited by">
              {invitation.invitedByDisplayName}
            </Descriptions.Item>
            <Descriptions.Item label="Expires">
              {formatDateShort(invitation.expiresAt)}
            </Descriptions.Item>
            {invitation.groupDepartments.length > 0 && (
              <Descriptions.Item label="Group departments">
                {invitation.groupDepartments.map((d) => d.name).join(', ')}
              </Descriptions.Item>
            )}
          </Descriptions>

          <div>
            <div className="mb-1.5 text-[12px] font-semibold">Assigned roles</div>
            <Space wrap>
              {invitation.roleAssignments.map((ra) => (
                <Tag
                  key={`${ra.roleId}-${ra.scopeType}-${ra.departmentId ?? ra.companyId ?? 'all'}`}
                  color="gold"
                >
                  {ra.roleName} ({ra.scopeType}
                  {ra.companyName ? `: ${ra.companyName}` : ''}
                  {ra.departmentName ? ` / ${ra.departmentName}` : ''})
                </Tag>
              ))}
            </Space>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
