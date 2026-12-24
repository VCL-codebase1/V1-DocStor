'use client';

import { useState } from 'react';
import Link from 'next/link';
import { App, Button, Input, Table, Tag } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import type { DocumentLibraryItem } from '@v1-docstor/contracts';
import { DocumentSubnav } from '@/components/documents/shared/document-subnav';
import { PageHeader } from '@/components/shared/page-header';
import { EmptyState, ErrorState, LoadingState } from '@/components/shared/state-feedback';
import { LifecycleReasonModal } from '@/components/tenant/shared/lifecycle-reason-modal';
import { useLibraries, useLibraryMutations } from '@/hooks/documents/use-libraries-folders';
import { useDocLookupCompanies } from '@/hooks/documents/use-document-lookups';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import { LibraryFormModal } from './library-form-modal';

export function LibrariesListView() {
  const { message } = App.useApp();
  const { hasPermission } = useTenantApi();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<DocumentLibraryItem | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<DocumentLibraryItem | null>(null);

  const libsQ = useLibraries({ search: search.trim() || undefined, pageSize: 50 });
  const companiesQ = useDocLookupCompanies();
  const muts = useLibraryMutations();
  const canCreate = hasPermission('library:create');
  const canUpdate = hasPermission('library:update');
  const canArchive = hasPermission('library:archive');

  return (
    <div className="space-y-2 pb-10">
      <PageHeader
        refresh={[libsQ]}
        title="Document Libraries"
        description="Manage tenant-owned and company-owned containers for organisational documents."
        actions={
          canCreate ? (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => {
                setEditing(null);
                setModalOpen(true);
              }}
            >
              New library
            </Button>
          ) : null
        }
      />
      <DocumentSubnav />

      <div className="mb-3 flex justify-between gap-2">
        <Input.Search
          allowClear
          placeholder="Search libraries"
          className="w-72"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {libsQ.isLoading ? (
        <LoadingState rows={5} />
      ) : libsQ.isError ? (
        <ErrorState onRetry={() => void libsQ.refetch()} />
      ) : (libsQ.data?.items.length ?? 0) === 0 ? (
        <EmptyState
          title="No document libraries yet"
          description="Create a tenant-owned or company-owned library to organise folders and documents."
        />
      ) : (
        <Table<DocumentLibraryItem>
          rowKey="id"
          size="small"
          dataSource={libsQ.data?.items ?? []}
          pagination={{ pageSize: 20 }}
          columns={[
            {
              title: 'Library',
              render: (_, r) => (
                <Link
                  href={`/documents/libraries/${r.id}`}
                  className="font-semibold text-[#29251F] hover:text-[#764E01]"
                >
                  {r.name}
                </Link>
              ),
            },
            {
              title: 'Scope',
              render: (_, r) => (
                <Tag color={r.ownershipScope === 'tenant' ? 'gold' : 'blue'}>
                  {r.ownershipScope === 'tenant' ? 'Tenant-wide' : (r.companyName ?? 'Company')}
                </Tag>
              ),
            },
            { title: 'Folders', dataIndex: 'folderCount' },
            { title: 'Documents', dataIndex: 'documentCount' },
            {
              title: 'Status',
              dataIndex: 'status',
              render: (s: string) => <Tag color={s === 'active' ? 'success' : 'default'}>{s}</Tag>,
            },
            {
              title: 'Actions',
              render: (_, r) => (
                <div className="flex gap-2">
                  {canUpdate ? (
                    <Button
                      size="small"
                      onClick={() => {
                        setEditing(r);
                        setModalOpen(true);
                      }}
                    >
                      Edit
                    </Button>
                  ) : null}
                  {canArchive && r.status === 'active' ? (
                    <Button size="small" danger onClick={() => setArchiveTarget(r)}>
                      Archive
                    </Button>
                  ) : null}
                </div>
              ),
            },
          ]}
        />
      )}

      <LibraryFormModal
        open={modalOpen}
        editing={editing}
        companies={companiesQ.data?.items ?? []}
        submitting={muts.create.isPending || muts.update.isPending}
        onCancel={() => {
          setModalOpen(false);
          setEditing(null);
        }}
        onSubmit={async (values) => {
          try {
            if (editing) {
              await muts.update.mutateAsync({
                id: editing.id,
                input: { name: values.name, description: values.description ?? null },
              });
              message.success('Library updated.');
            } else {
              await muts.create.mutateAsync(values);
              message.success('Library created.');
            }
            setModalOpen(false);
            setEditing(null);
          } catch (err) {
            message.error((err as Error).message);
          }
        }}
      />

      <LifecycleReasonModal
        open={Boolean(archiveTarget)}
        title="Archive document library"
        description={`Archive "${archiveTarget?.name ?? ''}"? Contained documents and files remain preserved.`}
        okText="Archive library"
        danger
        confirmLoading={muts.archive.isPending}
        onCancel={() => setArchiveTarget(null)}
        onConfirm={async (reason) => {
          if (!archiveTarget) return;
          try {
            await muts.archive.mutateAsync({ id: archiveTarget.id, reason });
            message.success('Library archived.');
            setArchiveTarget(null);
          } catch (err) {
            message.error((err as Error).message);
          }
        }}
      />
    </div>
  );
}
