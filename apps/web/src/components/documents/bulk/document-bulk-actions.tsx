'use client';
import { Alert, Button } from 'antd';
import type { DocumentSummaryItem } from '@v1-docstor/contracts';
import { BulkActionBar } from '@/components/shared/bulk-action-bar';
import { StepUpMfaModal } from '@/components/platform/step-up-modal';
import { LifecycleReasonModal } from '@/components/tenant/shared/lifecycle-reason-modal';
import { useDocLookupMembers } from '@/hooks/documents/use-document-lookups';
import { useBulkDocumentActions } from '@/hooks/documents/use-bulk-document-actions';
import type { DocumentMoves } from '@/hooks/documents/use-document-moves';
import { GrantAccessModal } from '../detail/grant-access-modal';
import { MoveDialog } from '../move/move-dialog';

function SelectionSummary({ documents }: { documents: DocumentSummaryItem[] }) {
  return (
    <ul className="my-3 max-h-32 overflow-auto text-sm">
      {documents.map((doc) => (
        <li key={doc.id}>
          <strong>{doc.reference}</strong> · {doc.title}
        </li>
      ))}
    </ul>
  );
}

function ShareDialog({ vm }: { vm: ReturnType<typeof useBulkDocumentActions> }) {
  const members = useDocLookupMembers();
  if (!vm.dialog) return null;
  const { documents } = vm.dialog;
  return (
    <GrantAccessModal
      open
      title={documents.length === 1 ? 'Share document' : `Share ${documents.length} documents`}
      description={
        <>
          <SelectionSummary documents={documents} />
          {members.isError && (
            <Alert
              type="error"
              title="Could not load members."
              action={<Button onClick={() => void members.refetch()}>Retry</Button>}
            />
          )}
        </>
      }
      loadingMembers={members.isLoading}
      members={members.data?.items ?? []}
      submitting={!!vm.busy}
      onCancel={vm.close}
      onSubmit={async (grant) => vm.submit({ kind: 'share', grant })}
    />
  );
}

export function DocumentBulkActions({ moves }: { moves: DocumentMoves }) {
  const vm = useBulkDocumentActions(moves);
  const archive = vm.dialog?.kind === 'archive' ? vm.dialog.documents : undefined;
  return (
    <>
      <BulkActionBar
        selectedCount={moves.selected.length}
        onClear={() => moves.select([])}
        onAction={vm.start}
        disabledReasons={vm.disabledReasons}
        busy={vm.busy}
      />
      {moves.request && (
        <MoveDialog request={moves.request} done={moves.done} close={moves.close} />
      )}
      {vm.dialog?.kind === 'share' && <ShareDialog vm={vm} />}
      {archive && (
        <LifecycleReasonModal
          open
          title={archive.length === 1 ? 'Archive document' : `Archive ${archive.length} documents`}
          description={
            <>
              <SelectionSummary documents={archive} />
              Archiving hides these documents from active views and keeps their files, versions and
              audit history.
            </>
          }
          danger
          okText="Archive"
          confirmLoading={!!vm.busy}
          onCancel={vm.close}
          onConfirm={(reason) => vm.submit({ kind: 'archive', reason })}
        />
      )}
      {vm.stepUpOpen && <StepUpMfaModal open onCancel={vm.cancelStepUp} onVerified={vm.verified} />}
    </>
  );
}
