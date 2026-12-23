'use client';
import { Alert, Button, Modal, Select, TreeSelect, Typography } from 'antd';
import { useMoveDestination, type MoveRequest } from '@/hooks/documents/use-move-destination';

export function MoveDialog({
  request,
  close,
  done,
}: {
  request: MoveRequest;
  close: () => void;
  done: () => void;
}) {
  const vm = useMoveDestination(request, done);
  const { libraries, move, folders } = vm;
  const [first] = request.documents;
  const total = request.documents.length;
  const busy = move.isPending;
  const selected = vm.options.some((l) => l.id === vm.libraryId);
  const source = first?.libraryId === vm.libraryId && !selected ? first.libraryName : undefined;
  const disabled = !vm.valid || !vm.count || !selected || libraries.isError;
  return (
    <Modal
      open
      title={total === 1 ? 'Move document' : `Move ${total} documents`}
      mask={{ closable: false }}
      keyboard={false}
      closable={!busy}
      cancelButtonProps={{ disabled: busy }}
      confirmLoading={busy}
      okText={vm.count > 1 ? `Move ${vm.count} documents` : 'Move'}
      okButtonProps={{ disabled }}
      onCancel={close}
      onOk={() => move.mutate()}
    >
      <div className="space-y-4 py-2">
        <div className="max-h-32 overflow-auto">
          {request.documents.map((d) => (
            <div key={d.id} className="mb-1">
              <strong>{d.title}</strong> · {d.reference}
              <br />
              <Typography.Text type="secondary">
                {d.libraryName} / {d.folderName ?? 'Root'}
              </Typography.Text>
            </div>
          ))}
        </div>
        <div>
          <label htmlFor="move-library">Destination library</label>
          <Select
            id="move-library"
            className="w-full"
            loading={libraries.isFetching}
            disabled={busy}
            showSearch={{ optionFilterProp: 'label' }}
            value={selected ? vm.libraryId : undefined}
            placeholder={source ?? 'Choose a library'}
            onChange={vm.changeLibrary}
            options={vm.options.map((l) => ({ label: l.name, value: l.id }))}
          />
          {libraries.hasNextPage && (
            <Button
              size="small"
              type="link"
              loading={libraries.isFetchingNextPage}
              onClick={() => void libraries.fetchNextPage()}
            >
              Load more libraries
            </Button>
          )}
          <Typography.Text type="secondary">
            {first?.companyName
              ? `Only libraries owned by ${first.companyName} are available.`
              : 'Only workspace-wide libraries are available.'}
          </Typography.Text>
        </div>
        <div>
          <label htmlFor="move-folder">Destination folder</label>
          <TreeSelect
            id="move-folder"
            className="w-full"
            placeholder="Choose a folder or the library root"
            showSearch={{ treeNodeFilterProp: 'title' }}
            treeDataSimpleMode
            treeDefaultExpandedKeys={['root']}
            loading={folders.isFetching}
            disabled={busy || !selected || !folders.data}
            value={vm.folderId === null ? 'root' : vm.folderId}
            onChange={(id: string) => vm.changeFolder(id === 'root' ? null : id)}
            treeData={[
              { id: 'root', pId: null, value: 'root', title: 'Library root' },
              ...(folders.data ?? [])
                .filter((f) => f.status === 'active')
                .map((f) => ({
                  id: f.id,
                  pId: f.parentFolderId ?? 'root',
                  value: f.id,
                  title: f.name,
                })),
            ]}
          />
        </div>
        {vm.valid && (
          <div className="break-words" aria-live="polite">
            <strong>Move to </strong>
            {vm.destination}
          </div>
        )}
        {vm.valid && vm.count < total && (
          <Alert
            type="info"
            showIcon
            title={
              vm.count === 0
                ? 'Already in this location.'
                : `${total - vm.count} already here. Only the remaining documents will move.`
            }
          />
        )}
        {libraries.isError || folders.isError ? (
          <Alert
            type="error"
            showIcon
            title="Could not load the destination."
            action={
              <Button onClick={() => void (libraries.isError ? libraries : folders).refetch()}>
                Retry
              </Button>
            }
          />
        ) : move.isError ? (
          <Alert type="error" showIcon title={move.error.message} />
        ) : null}
      </div>
    </Modal>
  );
}
