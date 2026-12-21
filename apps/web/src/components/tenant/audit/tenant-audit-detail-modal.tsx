'use client';

import { Descriptions, Modal } from 'antd';
import type { TenantAuditEventItem } from '@v1-docstor/contracts';
import { UI_COLORS } from '@/theme/brand-theme';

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
      maskClosable={false}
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
          </Descriptions>
          <div>
            <div className="mb-1 text-[12px] font-semibold">Metadata</div>
            <pre
              className="max-h-52 overflow-auto rounded-lg border p-3 text-[12px]"
              style={{ borderColor: UI_COLORS.border, backgroundColor: UI_COLORS.surfaceWarm }}
            >
              {JSON.stringify(event.metadata, null, 2)}
            </pre>
          </div>
          {event.beforeState || event.afterState ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <div className="mb-1 text-[12px] font-semibold">Before state</div>
                <pre
                  className="max-h-40 overflow-auto rounded-lg border p-2 text-[11px]"
                  style={{ borderColor: UI_COLORS.border, backgroundColor: UI_COLORS.surfaceWarm }}
                >
                  {JSON.stringify(event.beforeState, null, 2)}
                </pre>
              </div>
              <div>
                <div className="mb-1 text-[12px] font-semibold">After state</div>
                <pre
                  className="max-h-40 overflow-auto rounded-lg border p-2 text-[11px]"
                  style={{ borderColor: UI_COLORS.border, backgroundColor: UI_COLORS.surfaceWarm }}
                >
                  {JSON.stringify(event.afterState, null, 2)}
                </pre>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
