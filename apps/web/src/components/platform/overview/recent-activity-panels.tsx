'use client';

import Link from 'next/link';
import { AuditOutlined } from '@ant-design/icons';
import { Card, Col, Row, Table } from 'antd';
import type { PlatformAuditEventItem, TenantSummaryItem } from '@v1-docstor/contracts';
import {
  AuditOutcomeTag,
  formatStorageBytes,
  formatUtcTimestamp,
  TenantStatusTag,
} from '@/components/platform/platform-badges';

interface RecentActivityPanelsProps {
  recentTenants: TenantSummaryItem[];
  recentActivity: PlatformAuditEventItem[];
}

export function RecentActivityPanels({ recentTenants, recentActivity }: RecentActivityPanelsProps) {
  return (
    <Row gutter={[16, 16]}>
      <Col xs={24} lg={12}>
        <Card
          title="Recent Provisioned Tenants"
          className="border-[#E8E4DD]"
          extra={<Link href="/platform/tenants">View all</Link>}
        >
          <Table
            rowKey="id"
            size="small"
            pagination={false}
            dataSource={recentTenants}
            columns={[
              {
                title: 'Tenant',
                render: (_, row) => (
                  <div>
                    <Link
                      href={`/platform/tenants/${row.id}`}
                      className="font-semibold text-[#29251F] hover:text-[#764E01]"
                    >
                      {row.displayName}
                    </Link>
                    <div className="text-[11.5px] text-[#5F5F5F]">{row.slug}</div>
                  </div>
                ),
              },
              {
                title: 'Status',
                dataIndex: 'status',
                render: (status: string) => <TenantStatusTag status={status} />,
              },
              {
                title: 'Quota',
                dataIndex: 'allocatedQuotaBytes',
                render: (bytes: string) => formatStorageBytes(bytes),
              },
            ]}
          />
        </Card>
      </Col>

      <Col xs={24} lg={12}>
        <Card
          title="Recent Platform Security Activity"
          className="border-[#E8E4DD]"
          extra={
            <Link href="/platform/audit" className="inline-flex items-center gap-1">
              <AuditOutlined /> Full log
            </Link>
          }
        >
          <Table
            rowKey="id"
            size="small"
            pagination={false}
            dataSource={recentActivity}
            columns={[
              {
                title: 'Event',
                render: (_, row) => (
                  <div>
                    <div className="font-mono text-[12px] text-[#29251F]">{row.eventType}</div>
                    <div className="text-[11.5px] text-[#5F5F5F]">
                      {row.actorDisplayName ?? 'System'} · {formatUtcTimestamp(row.occurredAt)}
                    </div>
                  </div>
                ),
              },
              {
                title: 'Outcome',
                dataIndex: 'outcome',
                width: 96,
                render: (outcome: string) => <AuditOutcomeTag outcome={outcome} />,
              },
            ]}
          />
        </Card>
      </Col>
    </Row>
  );
}
