'use client';

import Link from 'next/link';
import {
  ApartmentOutlined,
  BankOutlined,
  MailOutlined,
  SafetyCertificateOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { useOperations } from '@/hooks/tenant/use-operations';
import { PersonalActivity } from './personal-activity';
import { Button, Card, Col, Row, Tag } from 'antd';
import { LiveDocumentStatsWidgets } from '@/components/dashboard/live-document-stats-widgets';
import { SetupStatus } from './setup-status';
import { PageHeader } from '@/components/shared/page-header';
import { EmptyState, ErrorState, LoadingState } from '@/components/shared/state-feedback';
import { formatDateShort } from '@/components/tenant/shared/tenant-badges';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';

import { BRAND_COLORS } from '@/theme/brand-theme';

export function LiveDashboardView({
  greeting,
  userDisplayName,
  workspaceName,
}: {
  greeting: string;
  userDisplayName: string;
  workspaceName: string;
}) {
  const { hasPermission } = useTenantApi();
  const liveQuery = useOperations();
  const live = liveQuery.data;

  return (
    <div className="space-y-4">
      <PageHeader
        refresh={[liveQuery]}
        title={`${greeting}, ${userDisplayName}`}
        description={`Live workspace overview for ${live?.tenantName ?? workspaceName}${
          live?.scopeType === 'company' ? ' · Company-scoped view' : ' · Tenant-wide view'
        }`}
        actions={
          <>
            <Link href="/documents">
              <Button icon={<ApartmentOutlined />}>Document Library</Button>
            </Link>
            {hasPermission('document:create') && (
              <Link href="/documents/new">
                <Button type="primary" icon={<TeamOutlined />}>
                  Register Document
                </Button>
              </Link>
            )}
          </>
        }
      />

      {liveQuery.isLoading ? (
        <LoadingState rows={6} />
      ) : liveQuery.isError || !live ? (
        <ErrorState onRetry={() => void liveQuery.refetch()} />
      ) : (
        <>
          <Row gutter={[16, 16]}>
            {live.canViewOrganisation && (
              <Col xs={24} sm={12} xl={6}>
                <Card className="h-full border-[#E8E4DD]">
                  <div className="flex items-center justify-between text-[13px] text-[#5F5F5F]">
                    <span>Companies</span>
                    <BankOutlined style={{ color: BRAND_COLORS.brownPrimary }} />
                  </div>
                  <div className="mt-2 text-[28px] font-bold text-[#29251F]">
                    {live.companiesCount}
                  </div>
                  <div className="mt-1 text-[12px] text-[#5F5F5F]">
                    {live.activeCompaniesCount} active
                  </div>
                </Card>
              </Col>
            )}
            {live.canViewOrganisation && (
              <Col xs={24} sm={12} xl={6}>
                <Card className="h-full border-[#E8E4DD]">
                  <div className="flex items-center justify-between text-[13px] text-[#5F5F5F]">
                    <span>Active departments &amp; branches</span>
                    <ApartmentOutlined style={{ color: BRAND_COLORS.brownPrimary }} />
                  </div>
                  <div className="mt-2 text-[28px] font-bold text-[#29251F]">
                    {live.departmentsCount}
                  </div>
                  <div className="mt-1 text-[12px] text-[#5F5F5F]">
                    {live.branchesCount} branches configured
                  </div>
                </Card>
              </Col>
            )}
            {live.canViewMembers && (
              <Col xs={24} sm={12} xl={6}>
                <Card className="h-full border-[#E8E4DD]">
                  <div className="flex items-center justify-between text-[13px] text-[#5F5F5F]">
                    <span>Active Members</span>
                    <TeamOutlined style={{ color: BRAND_COLORS.brownPrimary }} />
                  </div>
                  <div className="mt-2 text-[28px] font-bold text-[#29251F]">
                    {live.activeMembersCount}
                  </div>
                  <div className="mt-1 text-[12px] text-[#5F5F5F]">
                    {live.configuredRolesCount !== null
                      ? `${live.configuredRolesCount} roles configured`
                      : ''}
                  </div>
                </Card>
              </Col>
            )}
            {live.canViewInvitations && (
              <Col xs={24} sm={12} xl={6}>
                <Card className="h-full border-[#E8E4DD]">
                  <div className="flex items-center justify-between text-[13px] text-[#5F5F5F]">
                    <span>Pending Invitations</span>
                    <MailOutlined style={{ color: BRAND_COLORS.brownPrimary }} />
                  </div>
                  <div className="mt-2 text-[28px] font-bold text-[#29251F]">
                    {live.pendingInvitationsCount}
                  </div>
                  <div className="mt-1 text-[12px] text-[#5F5F5F]">Awaiting activation</div>
                </Card>
              </Col>
            )}
          </Row>

          {live.onboarding ? <SetupStatus checklist={live.onboarding} /> : null}

          {live.canViewDocuments && <PersonalActivity live={live} />}
          {(live.canViewDocuments || live.allocatedQuotaBytes !== null) && (
            <LiveDocumentStatsWidgets live={live} />
          )}

          {live.canReadAudit && (
            <Card
              title={
                <span className="flex items-center gap-2">
                  <SafetyCertificateOutlined style={{ color: BRAND_COLORS.brownPrimary }} />
                  Recent Administrative Activity
                </span>
              }
              extra={<Link href="/administration/audit">View audit log &rarr;</Link>}
              className="border-[#E8E4DD]"
            >
              {live.recentActivity.length === 0 ? (
                <EmptyState
                  title="No administrative events yet"
                  description="Actions across companies, departments, members, roles, documents, and invitations will appear here."
                />
              ) : (
                <div className="divide-y divide-[#E8E4DD]">
                  {live.recentActivity.map((ev) => (
                    <div key={ev.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-semibold text-[#29251F]">
                          {ev.eventType.replace(/[._]/g, ' ')}
                        </div>
                        <div className="truncate text-[12px] text-[#5F5F5F]">
                          {ev.actorDisplayName ?? 'System'} · {ev.targetEntityType}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <Tag color={ev.outcome === 'success' ? 'success' : 'error'}>
                          {ev.outcome}
                        </Tag>
                        <span className="text-[11.5px] text-[#5F5F5F]">
                          {formatDateShort(ev.occurredAt)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}
        </>
      )}
    </div>
  );
}
