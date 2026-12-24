'use client';

import { useState } from 'react';
import { App, Button, Table, Tag } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import type { DocumentCategoryItem } from '@v1-docstor/contracts';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState, LoadingState } from '@/components/shared/state-feedback';
import { LifecycleReasonModal } from '@/components/tenant/shared/lifecycle-reason-modal';
import { AdministrationTabs } from '@/components/tenant/shared/tenant-section-tabs';
import {
  useDocumentCategories,
  useDocumentCategoryMutations,
} from '@/hooks/documents/use-document-config';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import { CategoryFormModal } from './category-form-modal';

export function DocumentCategoriesView() {
  const { message } = App.useApp();
  const { hasPermission } = useTenantApi();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<DocumentCategoryItem | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<DocumentCategoryItem | null>(null);

  const q = useDocumentCategories(true);
  const muts = useDocumentCategoryMutations();
  const canManage = hasPermission('document_category:manage');

  return (
    <div className="space-y-2 pb-10">
      <PageHeader
        refresh={[q]}
        title="Document Categories"
        description="Configure tenant document categories. Updating or archiving never renumbers existing documents."
        actions={
          canManage ? (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => {
                setEditing(null);
                setModalOpen(true);
              }}
            >
              New category
            </Button>
          ) : null
        }
      />
      <AdministrationTabs />

      {q.isLoading ? (
        <LoadingState rows={6} />
      ) : q.isError ? (
        <ErrorState onRetry={() => void q.refetch()} />
      ) : (
        <Table<DocumentCategoryItem>
          rowKey="id"
          size="small"
          dataSource={q.data ?? []}
          pagination={{ pageSize: 25 }}
          columns={[
            {
              title: 'Code',
              dataIndex: 'code',
              render: (v: string) => <Tag color="gold">{v}</Tag>,
            },
            { title: 'Name', dataIndex: 'name' },
            { title: 'Default Type', dataIndex: 'defaultDocumentType' },
            { title: 'Documents', dataIndex: 'documentCount' },
            {
              title: 'Status',
              dataIndex: 'status',
              render: (s: string) => <Tag color={s === 'active' ? 'success' : 'default'}>{s}</Tag>,
            },
            {
              title: 'Actions',
              render: (_, r) =>
                canManage ? (
                  <div className="flex gap-2">
                    <Button
                      size="small"
                      onClick={() => {
                        setEditing(r);
                        setModalOpen(true);
                      }}
                    >
                      Edit
                    </Button>
                    {r.status === 'active' ? (
                      <Button size="small" danger onClick={() => setArchiveTarget(r)}>
                        Archive
                      </Button>
                    ) : null}
                  </div>
                ) : null,
            },
          ]}
        />
      )}

      <CategoryFormModal
        open={modalOpen}
        editing={editing}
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
                input: {
                  name: values.name,
                  description: values.description ?? null,
                  defaultDocumentType: values.defaultDocumentType,
                },
              });
              message.success('Category updated.');
            } else {
              await muts.create.mutateAsync(values);
              message.success('Category created.');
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
        title="Archive document category"
        description={`Archive category ${archiveTarget?.code ?? ''}? Existing document references are preserved.`}
        okText="Archive category"
        danger
        confirmLoading={muts.archive.isPending}
        onCancel={() => setArchiveTarget(null)}
        onConfirm={async (reason) => {
          if (!archiveTarget) return;
          try {
            await muts.archive.mutateAsync({ id: archiveTarget.id, reason });
            message.success('Category archived.');
            setArchiveTarget(null);
          } catch (err) {
            message.error((err as Error).message);
          }
        }}
      />
    </div>
  );
}
