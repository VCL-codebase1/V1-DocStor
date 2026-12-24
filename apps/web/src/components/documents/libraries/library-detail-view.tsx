'use client';

import { useState } from 'react';
import Link from 'next/link';
import { App, Button, Card, Modal, Select, Table, Tag } from 'antd';
import { FolderAddOutlined, FileAddOutlined } from '@ant-design/icons';
import type { FolderItem } from '@v1-docstor/contracts';
import { FolderFormModal } from '@/components/documents/library/folder-form-modal';
import { PageBack } from '@/components/shared/page-back';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState, LoadingState } from '@/components/shared/state-feedback';
import { LifecycleReasonModal } from '@/components/tenant/shared/lifecycle-reason-modal';
import {
  useFolderMutations,
  useLibraryDetail,
  useLibraryFolders,
} from '@/hooks/documents/use-libraries-folders';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';

export function LibraryDetailView({ libraryId }: { libraryId: string }) {
  const { message } = App.useApp();
  const { hasPermission } = useTenantApi();
  const libQ = useLibraryDetail(libraryId);
  const foldersQ = useLibraryFolders(libraryId, true);
  const muts = useFolderMutations(libraryId);

  const [folderModal, setFolderModal] = useState(false);
  const [editingFolder, setEditingFolder] = useState<FolderItem | null>(null);
  const [moveTarget, setMoveTarget] = useState<FolderItem | null>(null);
  const [moveParentId, setMoveParentId] = useState<string | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<FolderItem | null>(null);

  if (libQ.isLoading) return <LoadingState rows={5} />;
  if (libQ.isError || !libQ.data)
    return (
      <>
        <PageBack />
        <ErrorState onRetry={() => void libQ.refetch()} />
      </>
    );

  const lib = libQ.data;
  const folders = foldersQ.data ?? [];
  const canCreate = hasPermission('folder:create') && lib.status === 'active';
  const canUpdate = hasPermission('folder:update');
  const canMove = hasPermission('folder:move');
  const canArchive = hasPermission('folder:archive');

  return (
    <div className="space-y-4 pb-10">
      <PageHeader
        refresh={[libQ, foldersQ]}
        title={lib.name}
        description={`${lib.ownershipScope === 'tenant' ? 'Tenant-owned library' : (lib.companyName ?? 'Company-owned library')} · ${lib.documentCount} documents`}
        actions={
          <>
            <Link href={`/documents?libraryId=${lib.id}&fromLibrary=true`}>
              <Button>Browse library</Button>
            </Link>
            {canCreate ? (
              <Button
                icon={<FolderAddOutlined />}
                onClick={() => {
                  setEditingFolder(null);
                  setFolderModal(true);
                }}
              >
                New folder
              </Button>
            ) : null}
            <Link href="/documents/new">
              <Button type="primary" icon={<FileAddOutlined />}>
                Register document
              </Button>
            </Link>
          </>
        }
      />

      <Card title="Folders" className="border-[#E8E4DD]">
        <Table<FolderItem>
          rowKey="id"
          size="small"
          loading={foldersQ.isLoading}
          dataSource={folders}
          pagination={{ pageSize: 20 }}
          columns={[
            {
              title: 'Folder',
              render: (_, r) =>
                r.status === 'active' ? (
                  <Link href={`/documents?libraryId=${lib.id}&folderId=${r.id}&fromLibrary=true`}>
                    {r.name}
                  </Link>
                ) : (
                  r.name
                ),
            },
            {
              title: 'Parent Folder',
              render: (_, r) =>
                folders.find((f) => f.id === r.parentFolderId)?.name ?? 'Library root',
            },
            { title: 'Subfolders', dataIndex: 'childFolderCount' },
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
                        setEditingFolder(r);
                        setFolderModal(true);
                      }}
                    >
                      Rename
                    </Button>
                  ) : null}
                  {canMove && r.status === 'active' ? (
                    <Button
                      size="small"
                      onClick={() => {
                        setMoveTarget(r);
                        setMoveParentId(r.parentFolderId);
                      }}
                    >
                      Move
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
      </Card>

      <FolderFormModal
        open={folderModal}
        editing={editingFolder}
        parentFolderName={null}
        submitting={muts.create.isPending || muts.update.isPending}
        onCancel={() => {
          setFolderModal(false);
          setEditingFolder(null);
        }}
        onSubmit={async (values) => {
          try {
            if (editingFolder) {
              await muts.update.mutateAsync({ id: editingFolder.id, input: values });
              message.success('Folder updated.');
            } else {
              await muts.create.mutateAsync({ ...values, parentFolderId: null });
              message.success('Folder created.');
            }
            setFolderModal(false);
            setEditingFolder(null);
          } catch (err) {
            message.error((err as Error).message);
          }
        }}
      />

      <Modal
        open={Boolean(moveTarget)}
        title={`Move "${moveTarget?.name ?? ''}"`}
        okText="Move folder"
        confirmLoading={muts.move.isPending}
        mask={{ closable: false }}
        keyboard={false}
        onCancel={() => setMoveTarget(null)}
        onOk={async () => {
          if (!moveTarget) return;
          try {
            await muts.move.mutateAsync({
              id: moveTarget.id,
              input: { targetParentFolderId: moveParentId },
            });
            message.success('Folder moved.');
            setMoveTarget(null);
          } catch (err) {
            message.error((err as Error).message);
          }
        }}
      >
        <div className="mt-3 space-y-2">
          <div className="text-[13px] text-[#5F5F5F]">
            Select destination parent folder inside this library (cycles are blocked).
          </div>
          <Select
            className="w-full"
            allowClear
            placeholder="Library root"
            value={moveParentId}
            onChange={(val) => setMoveParentId(val ?? null)}
            options={folders
              .filter((f) => f.id !== moveTarget?.id && f.status === 'active')
              .map((f) => ({ value: f.id, label: f.name }))}
          />
        </div>
      </Modal>

      <LifecycleReasonModal
        open={Boolean(archiveTarget)}
        title="Archive folder"
        description="Archiving this folder preserves all contained documents and files."
        okText="Archive folder"
        danger
        confirmLoading={muts.archive.isPending}
        onCancel={() => setArchiveTarget(null)}
        onConfirm={async (reason) => {
          if (!archiveTarget) return;
          try {
            await muts.archive.mutateAsync({ id: archiveTarget.id, reason });
            message.success('Folder archived.');
            setArchiveTarget(null);
          } catch (err) {
            message.error((err as Error).message);
          }
        }}
      />
    </div>
  );
}
