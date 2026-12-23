'use client';

import { Descriptions, Modal } from 'antd';
import type { PlatformAuditEventItem } from '@v1-docstor/contracts';
import { formatUtcTimestamp } from '@/components/platform/platform-badges';

interface AuditPayloadModalProps {
  event: PlatformAuditEventItem | null;
  onClose: () => void;
}

export function AuditPayloadModal({ event, onClose }: AuditPayloadModalProps) {
  return (
    <Modal
      open={event !== null}
      onCancel={onClose}
      footer={null}
      mask={{ closable: false }}
      keyboard={false}
      width={600}
      title="Audit Event Payload"
    >
      {event ? (
        <div className="space-y-4">
          <Descriptions column={1} size="small" bordered>
            <Descriptions.Item label="Event Type">
              <code>{event.eventType}</code>
            </Descriptions.Item>
            <Descriptions.Item label="Correlation ID">
              <code>{event.correlationId ?? 'None'}</code>
            </Descriptions.Item>
            <Descriptions.Item label="Occurred At">
              {formatUtcTimestamp(event.occurredAt)}
            </Descriptions.Item>
          </Descriptions>
          <pre className="max-h-72 overflow-auto rounded-lg border border-[#E8E4DD] bg-[#FCF9F2] p-3 text-[12px] text-[#29251F]">
            {JSON.stringify(event.metadata, null, 2)}
          </pre>
        </div>
      ) : null}
    </Modal>
  );
}
