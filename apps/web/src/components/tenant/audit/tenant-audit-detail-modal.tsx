'use client';

import { Descriptions, Modal } from 'antd';
import type { TenantAuditEventItem } from '@v1-docstor/contracts';

interface TenantAuditDetailModalProps {
  event: TenantAuditEventItem | null;
  onClose: () => void;
}

export function TenantAuditDetailModal({ event, onClose }: TenantAuditDetailModalProps) {
  return (
    <Modal
      open={event !== null}
      onCancel={onClose}
      footer={null}
      mask={{ closable: false }}
      keyboard={false}
      width={680}
      title="Audit Event Details"
    >
      {event ? (
        <div className="space-y-4">
          <Descriptions column={1} size="small" bordered>
            <Descriptions.Item label="Event Type">
              <code>{event.eventType}</code>
            </Descriptions.Item>
            <Descriptions.Item label="Target">
              {event.targetEntityType} ({event.targetEntityId ?? '—'})
            </Descriptions.Item>
            <Descriptions.Item label="Outcome">{event.outcome}</Descriptions.Item>
            <Descriptions.Item label="Correlation ID">
              <code>{event.correlationId ?? 'None'}</code>
            </Descriptions.Item>
            <Descriptions.Item label="Occurred At">{event.occurredAt}</Descriptions.Item>
            <Descriptions.Item label="Actor">
              {event.actorDisplayName ?? event.actorType}
            </Descriptions.Item>
          </Descriptions>
          <p>
            Detailed payloads and before/after values are withheld to protect sensitive information.
          </p>
        </div>
      ) : null}
    </Modal>
  );
}
