'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Button, Card, Input, Select, Space, Statistic, Table, Tabs } from 'antd';
import { DeleteOutlined, LockOutlined, RollbackOutlined } from '@ant-design/icons';
import type {
  DocumentLifecycleStatus,
  LegalHoldItem,
  RecordsDocumentItem,
  RecordsTab,
  RetentionPolicyItem,
} from '@v1-docstor/contracts';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState, LoadingState } from '@/components/shared/state-feedback';
import { LifecycleStatusBadge } from '@/components/documents/shared/document-badges';
import { useDocumentCategories } from '@/hooks/documents/use-document-config';
import { useDocLookupCompanies } from '@/hooks/documents/use-document-lookups';
import {
  useDisposalCertificates,
  useLegalHolds,
  useRecordsMutations,
  useRecordsOverview,
  useRetentionPolicies,
} from '@/hooks/documents/use-records';
import { CertificatesPanel } from './certificates-panel';
import { DisposalActionModal, type DisposalModalMode } from './disposal-action-modal';
import { ApplyLegalHoldModal } from './legal-hold-modal';
import { LegalHoldsPanel } from './legal-holds-panel';
import { formatBytes, RetentionEligibilityTag } from './records-badges';
import { RetentionPoliciesPanel } from './retention-policies-panel';
import { RetentionPolicyModal } from './retention-policy-modal';

export function RecordsView() {
  const [section, setSection] = useState('records');
  const [tab, setTab] = useState<RecordsTab>('all');
  const [companyId, setCompanyId] = useState<string | undefined>();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [policyModalOpen, setPolicyModalOpen] = useState(false);
  const [editingPolicy, setEditingPolicy] = useState<RetentionPolicyItem | null>(null);
  const [holdModalOpen, setHoldModalOpen] = useState(false);
  const [holdDocTarget, setHoldDocTarget] = useState<RecordsDocumentItem | null>(null);
  const [actionState, setActionState] = useState<{
    mode: DisposalModalMode;
    id: string;
    label: string;
  } | null>(null);

  const overviewQ = useRecordsOverview({
    tab,
    companyId,
    search: search.trim() || undefined,
    page,
    pageSize: 20,
  });
  const policiesQ = useRetentionPolicies();
  const holdsQ = useLegalHolds();
  const certsQ = useDisposalCertificates();
  const companiesQ = useDocLookupCompanies();
  const categoriesQ = useDocumentCategories(false);
  const muts = useRecordsMutations();

  const data = overviewQ.data;
  const companies = companiesQ.data?.items ?? [];

  const handleActionConfirm = async (reason: string) => {
    if (!actionState) return;
    if (actionState.mode === 'queue') {
      await muts.queueDisposal.mutateAsync({ documentId: actionState.id, payload: { reason } });
    } else if (actionState.mode === 'cancel') {
      await muts.cancelDisposal.mutateAsync({ documentId: actionState.id, payload: { reason } });
    } else if (actionState.mode === 'execute') {
      await muts.executeDisposal.mutateAsync({ documentId: actionState.id, payload: { reason } });
    } else if (actionState.mode === 'release_hold') {
      await muts.releaseHold.mutateAsync({
        holdId: actionState.id,
        payload: { releaseReason: reason },
      });
    } else if (actionState.mode === 'archive_policy') {
      await muts.archivePolicy.mutateAsync({ policyId: actionState.id, payload: { reason } });
    }
    setActionState(null);
  };

  return (
    <div className="space-y-4 pb-10">
      <PageHeader
        title="Records & Archives"
        description="Retention schedules, legal hold protection, controlled disposition and Certificates of Destruction."
        refresh={[overviewQ, policiesQ, holdsQ, certsQ]}
      />

      {overviewQ.isError ? (
        <ErrorState onRetry={() => void overviewQ.refetch()} />
      ) : !data ? (
        <LoadingState rows={6} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Card size="small">
              <Statistic title="Archived records" value={data.summary.archivedCount} />
            </Card>
            <Card size="small">
              <Statistic
                title="Eligible for disposal"
                value={data.summary.eligibleForDisposalCount}
              />
            </Card>
            <Card size="small">
              <Statistic title="Pending disposal" value={data.summary.pendingDisposalCount} />
            </Card>
            <Card size="small">
              <Statistic
                title="Active legal holds"
                value={data.summary.activeHoldsCount}
                styles={{
                  content: { color: data.summary.activeHoldsCount > 0 ? '#CF1322' : undefined },
                }}
              />
            </Card>
            <Card size="small">
              <Statistic title="Disposed records" value={data.summary.disposedCount} />
            </Card>
          </div>

          <Card>
            <Tabs
              activeKey={section}
              onChange={setSection}
              items={[
                {
                  key: 'records',
                  label: 'Records & Disposition',
                  children: (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Input.Search
                          allowClear
                          placeholder="Search title or reference"
                          className="w-full sm:w-72"
                          onSearch={(v) => {
                            setSearch(v);
                            setPage(1);
                          }}
                        />
                        <Select
                          allowClear
                          className="w-52"
                          placeholder="All companies"
                          value={companyId}
                          onChange={(v) => {
                            setCompanyId(v);
                            setPage(1);
                          }}
                          options={companies.map((c) => ({ value: c.id, label: c.displayName }))}
                        />
                      </div>
                      <Tabs
                        size="small"
                        activeKey={tab}
                        onChange={(k) => {
                          setTab(k as RecordsTab);
                          setPage(1);
                        }}
                        items={[
                          { key: 'all', label: 'All governed' },
                          { key: 'archived', label: `Archived (${data.summary.archivedCount})` },
                          {
                            key: 'eligible_for_disposal',
                            label: `Eligible (${data.summary.eligibleForDisposalCount})`,
                          },
                          {
                            key: 'pending_disposal',
                            label: `Pending (${data.summary.pendingDisposalCount})`,
                          },
                          { key: 'on_hold', label: `On hold (${data.summary.onHoldCount})` },
                          { key: 'disposed', label: `Disposed (${data.summary.disposedCount})` },
                        ]}
                      />
                      <Table<RecordsDocumentItem>
                        size="small"
                        rowKey="documentId"
                        loading={overviewQ.isFetching}
                        dataSource={data.items}
                        scroll={{ x: 1000 }}
                        locale={{ emptyText: 'No governed records match this view.' }}
                        pagination={{
                          current: data.page,
                          pageSize: data.pageSize,
                          total: data.total,
                          onChange: setPage,
                        }}
                        columns={[
                          {
                            title: 'Record',
                            render: (_, row) => (
                              <Link href={`/documents/${row.documentId}`}>
                                <strong>{row.title}</strong>
                                <div className="font-mono text-xs text-[#5F5F5F]">
                                  {row.reference} · {formatBytes(row.totalFileBytes)}
                                </div>
                              </Link>
                            ),
                          },
                          {
                            title: 'Lifecycle',
                            render: (_, row) => (
                              <LifecycleStatusBadge
                                status={row.lifecycleStatus as DocumentLifecycleStatus}
                              />
                            ),
                          },
                          {
                            title: 'Policy',
                            render: (_, row) => (
                              <div className="text-xs">
                                <div>{row.policyName ?? 'Unassigned'}</div>
                                <div className="text-[#5F5F5F]">{row.retentionLabel}</div>
                              </div>
                            ),
                          },
                          {
                            title: 'Disposition Status',
                            render: (_, row) => (
                              <RetentionEligibilityTag
                                isEligible={row.isEligibleForDisposal}
                                daysUntil={row.daysUntilEligible}
                                dispositionAction={row.dispositionAction}
                                activeHoldCount={row.activeHoldCount}
                                lifecycleStatus={row.lifecycleStatus}
                              />
                            ),
                          },
                          {
                            title: 'Actions',
                            render: (_, row) => (
                              <Space size="small">
                                {row.canApplyHold ? (
                                  <Button
                                    size="small"
                                    icon={<LockOutlined />}
                                    onClick={() => {
                                      setHoldDocTarget(row);
                                      setHoldModalOpen(true);
                                    }}
                                  >
                                    Hold
                                  </Button>
                                ) : null}
                                {row.canQueueDisposal ? (
                                  <Button
                                    size="small"
                                    onClick={() =>
                                      setActionState({
                                        mode: 'queue',
                                        id: row.documentId,
                                        label: row.reference,
                                      })
                                    }
                                  >
                                    Queue
                                  </Button>
                                ) : null}
                                {row.canCancelDisposal ? (
                                  <Button
                                    size="small"
                                    icon={<RollbackOutlined />}
                                    onClick={() =>
                                      setActionState({
                                        mode: 'cancel',
                                        id: row.documentId,
                                        label: row.reference,
                                      })
                                    }
                                  >
                                    Cancel
                                  </Button>
                                ) : null}
                                {row.canExecuteDisposal ? (
                                  <Button
                                    size="small"
                                    danger
                                    icon={<DeleteOutlined />}
                                    onClick={() =>
                                      setActionState({
                                        mode: 'execute',
                                        id: row.documentId,
                                        label: row.reference,
                                      })
                                    }
                                  >
                                    Dispose
                                  </Button>
                                ) : null}
                              </Space>
                            ),
                          },
                        ]}
                      />
                    </div>
                  ),
                },
                {
                  key: 'policies',
                  label: `Retention Policies (${data.summary.activePoliciesCount})`,
                  children: (
                    <RetentionPoliciesPanel
                      items={policiesQ.data ?? []}
                      isLoading={policiesQ.isLoading}
                      isError={policiesQ.isError}
                      onRetry={() => void policiesQ.refetch()}
                      onCreate={() => {
                        setEditingPolicy(null);
                        setPolicyModalOpen(true);
                      }}
                      onEdit={(p) => {
                        setEditingPolicy(p);
                        setPolicyModalOpen(true);
                      }}
                      onArchive={(p) =>
                        setActionState({ mode: 'archive_policy', id: p.id, label: p.name })
                      }
                    />
                  ),
                },
                {
                  key: 'holds',
                  label: `Legal Holds (${data.summary.activeHoldsCount})`,
                  children: (
                    <LegalHoldsPanel
                      items={holdsQ.data ?? []}
                      isLoading={holdsQ.isLoading}
                      isError={holdsQ.isError}
                      onRetry={() => void holdsQ.refetch()}
                      onCreate={() => {
                        setHoldDocTarget(null);
                        setHoldModalOpen(true);
                      }}
                      onRelease={(h: LegalHoldItem) =>
                        setActionState({
                          mode: 'release_hold',
                          id: h.id,
                          label: h.referenceCode,
                        })
                      }
                    />
                  ),
                },
                {
                  key: 'certificates',
                  label: 'Disposal Certificates',
                  children: (
                    <CertificatesPanel
                      items={certsQ.data ?? []}
                      isLoading={certsQ.isLoading}
                      isError={certsQ.isError}
                      onRetry={() => void certsQ.refetch()}
                    />
                  ),
                },
              ]}
            />
          </Card>
        </>
      )}

      <RetentionPolicyModal
        open={policyModalOpen}
        editing={editingPolicy}
        companies={companies}
        categories={categoriesQ.data ?? []}
        submitting={muts.createPolicy.isPending || muts.updatePolicy.isPending}
        onCancel={() => setPolicyModalOpen(false)}
        onCreate={async (payload) => {
          await muts.createPolicy.mutateAsync(payload);
          setPolicyModalOpen(false);
        }}
        onUpdate={async (policyId, payload) => {
          await muts.updatePolicy.mutateAsync({ policyId, payload });
          setPolicyModalOpen(false);
        }}
      />
      <ApplyLegalHoldModal
        open={holdModalOpen}
        presetDocument={
          holdDocTarget
            ? {
                documentId: holdDocTarget.documentId,
                reference: holdDocTarget.reference,
                title: holdDocTarget.title,
              }
            : null
        }
        companies={companies}
        submitting={muts.applyHold.isPending}
        onCancel={() => setHoldModalOpen(false)}
        onSubmit={async (payload) => {
          await muts.applyHold.mutateAsync(payload);
          setHoldModalOpen(false);
        }}
      />
      <DisposalActionModal
        open={Boolean(actionState)}
        mode={actionState?.mode ?? 'queue'}
        subjectLabel={actionState?.label ?? ''}
        submitting={
          muts.queueDisposal.isPending ||
          muts.cancelDisposal.isPending ||
          muts.executeDisposal.isPending ||
          muts.releaseHold.isPending ||
          muts.archivePolicy.isPending
        }
        onCancel={() => setActionState(null)}
        onConfirm={handleActionConfirm}
      />
    </div>
  );
}
