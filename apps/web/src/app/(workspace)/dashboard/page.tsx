'use client';

import Link from 'next/link';
import {
  ApartmentOutlined,
  CheckCircleOutlined,
  CloudServerOutlined,
  EditOutlined,
  FileTextOutlined,
  FolderOpenOutlined,
  PlusOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import {
  Button,
  Card,
  Col,
  Progress,
  Row,
  Space,
  Statistic,
  Table,
  Tag,
  Tooltip,
  Typography,
  type TableProps,
} from 'antd';
import type { DocumentActivity } from '@v1-docstor/contracts';
import { DemoBanner } from '@/components/shared/demo-banner';
import { PageHeader } from '@/components/shared/page-header';
import { DEMO_DASHBOARD_SUMMARY } from '@/lib/demo-data';
import { BRAND_COLORS, UI_COLORS } from '@/theme/brand-theme';

const ACTIVITY_COLUMNS: TableProps<DocumentActivity>['columns'] = [
  {
    title: 'Reference',
    dataIndex: 'documentReference',
    key: 'documentReference',
    render: (value: string) => (
      <Typography.Text strong style={{ color: BRAND_COLORS.brownPrimary }}>
        {value}
      </Typography.Text>
    ),
  },
  {
    title: 'Document & Action',
    dataIndex: 'documentTitle',
    key: 'documentTitle',
    render: (title: string, record) => (
      <div>
        <div className="font-medium text-[#1F2937]">{title}</div>
        <div className="text-xs text-[#5F5F5F]">
          {record.action} · {record.actorLabel}
        </div>
      </div>
    ),
  },
  {
    title: 'Company',
    dataIndex: 'company',
    key: 'company',
  },
  {
    title: 'Timestamp',
    dataIndex: 'occurredAt',
    key: 'occurredAt',
    render: (iso: string) => new Date(iso).toISOString().slice(0, 10),
  },
];

export default function DashboardPage() {
  const summary = DEMO_DASHBOARD_SUMMARY;
  const storagePercent = Math.round((summary.storageUsedMb / summary.storageQuotaMb) * 100);

  return (
    <div>
      <PageHeader
        title="Overview"
        description="Executive summary of controlled documents, subsidiaries and governance activity."
        actions={
          <Link href="/documents">
            <Button type="primary" icon={<FolderOpenOutlined />}>
              Open Document Library
            </Button>
          </Link>
        }
      />

      <DemoBanner context="These metrics, category distributions and recent activity entries use synthetic demonstration fixtures. Live database aggregation will be connected in upcoming phases." />

      <Row gutter={[16, 16]} className="mb-6">
        <Col xs={24} sm={12} xl={6}>
          <Card>
            <Statistic
              title="Total Documents"
              value={summary.totalDocuments}
              prefix={<FileTextOutlined style={{ color: BRAND_COLORS.brownPrimary }} />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} xl={6}>
          <Card>
            <Statistic
              title="Draft Documents"
              value={summary.draftDocuments}
              prefix={<EditOutlined style={{ color: UI_COLORS.warning }} />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} xl={6}>
          <Card>
            <Statistic
              title="Effective Documents"
              value={summary.effectiveDocuments}
              prefix={<CheckCircleOutlined style={{ color: UI_COLORS.success }} />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} xl={6}>
          <Card>
            <Statistic
              title="Companies"
              value={summary.companiesCount}
              prefix={<ApartmentOutlined style={{ color: BRAND_COLORS.sunsetYellowSecondary }} />}
            />
          </Card>
        </Col>
      </Row>

      <Row gutter={[16, 16]} className="mb-6">
        <Col xs={24} lg={16}>
          <Card
            title="Recent Document Activity"
            extra={
              <Tag
                style={{
                  backgroundColor: BRAND_COLORS.sunsetYellowSoft,
                  color: BRAND_COLORS.sunsetYellowInk,
                  borderColor: BRAND_COLORS.sunsetYellowSecondary,
                }}
              >
                Synthetic Demo
              </Tag>
            }
          >
            <Table<DocumentActivity>
              rowKey="id"
              columns={ACTIVITY_COLUMNS}
              dataSource={summary.recentActivity}
              pagination={false}
              size="small"
              scroll={{ x: 640 }}
            />
          </Card>
        </Col>

        <Col xs={24} lg={8}>
          <Space orientation="vertical" size={16} style={{ width: '100%' }}>
            <Card
              title="Storage Usage"
              extra={<CloudServerOutlined style={{ color: BRAND_COLORS.brownPrimary }} />}
            >
              <div className="mb-2 flex items-baseline justify-between">
                <Typography.Text strong>{summary.storageUsedMb} MB</Typography.Text>
                <Typography.Text type="secondary">
                  of {summary.storageQuotaMb} MB quota
                </Typography.Text>
              </div>
              <Progress
                percent={storagePercent}
                strokeColor={BRAND_COLORS.brownPrimary}
                railColor="#E5E7EB"
              />
              <Typography.Paragraph type="secondary" style={{ margin: '8px 0 0 0', fontSize: 12 }}>
                Private object storage integration is pending Supabase provisioning.
              </Typography.Paragraph>
            </Card>

            <Card title="Documents by Category">
              <div className="space-y-3">
                {summary.documentsByCategory.map((item) => (
                  <div key={item.category}>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="font-medium text-[#1F2937]">{item.category}</span>
                      <span className="text-[#5F5F5F]">
                        {item.count} ({item.percentage}%)
                      </span>
                    </div>
                    <Progress
                      percent={item.percentage}
                      showInfo={false}
                      size="small"
                      strokeColor={BRAND_COLORS.sunsetYellowSecondary}
                      railColor="#E5E7EB"
                    />
                  </div>
                ))}
              </div>
            </Card>
          </Space>
        </Col>
      </Row>

      <Card title="Quick Action Concepts (Preview Only)">
        <Space wrap>
          <Link href="/documents">
            <Button type="primary" icon={<FolderOpenOutlined />}>
              Browse Document Library
            </Button>
          </Link>
          <Tooltip title="Not yet implemented — private storage upload pipeline is planned for a subsequent phase.">
            <Button icon={<UploadOutlined />} disabled>
              Upload Document (Soon)
            </Button>
          </Tooltip>
          <Tooltip title="Not yet implemented — controlled document register creation is planned for a subsequent phase.">
            <Button icon={<PlusOutlined />} disabled>
              New Register Entry (Soon)
            </Button>
          </Tooltip>
          <Tooltip title="Not yet implemented — company management is planned for the multi-tenancy phase.">
            <Button icon={<ApartmentOutlined />} disabled>
              Add Company (Soon)
            </Button>
          </Tooltip>
        </Space>
      </Card>
    </div>
  );
}
