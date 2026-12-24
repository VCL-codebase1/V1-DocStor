'use client';

import { Alert, Button, Modal, Space, Tag } from 'antd';
import { DeliveryStatusTag } from '@/components/tenant/shared/tenant-badges';
import type { InvitationOutcome } from '@/hooks/tenant/use-employee-invitation-wizard';
import { UI_COLORS } from '@/theme/brand-theme';

interface WizardOutcomeModalProps {
  open: boolean;
  email: string;
  outcome: InvitationOutcome | null;
  onClose: () => void;
}

export function WizardOutcomeModal({ open, email, outcome, onClose }: WizardOutcomeModalProps) {
  const isOk =
    outcome?.deliveryStatus === 'sent' || outcome?.deliveryStatus === 'reconciled_existing_user';

  return (
    <Modal
      open={open && outcome !== null}
      title="Invitation recorded"
      onCancel={onClose}
      centered
      mask={{ closable: false }}
      keyboard={false}
      width={540}
      footer={
        <Button type="primary" onClick={onClose}>
          Done
        </Button>
      }
    >
      {outcome ? (
        <div className="space-y-3 pt-2">
          <Alert
            type={isOk ? 'success' : 'warning'}
            showIcon
            title={
              outcome.deliveryStatus === 'sent'
                ? 'Invitation email dispatched'
                : outcome.deliveryStatus === 'reconciled_existing_user'
                  ? 'Existing account notification processed'
                  : 'Invitation saved — email delivery needs attention'
            }
            description={
              outcome.deliveryError ??
              `Invitation ID: ${outcome.invitationId}. Expires at ${outcome.expiresAt}.`
            }
          />
          <Space wrap>
            <span className="text-[13px]" style={{ color: UI_COLORS.textSecondary }}>
              Delivery status:
            </span>
            <DeliveryStatusTag status={outcome.deliveryStatus} />
            <Tag>{email}</Tag>
          </Space>
        </div>
      ) : null}
    </Modal>
  );
}
