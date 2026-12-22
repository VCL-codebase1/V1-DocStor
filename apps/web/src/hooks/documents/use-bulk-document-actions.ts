'use client';
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import type { CreateDocumentAccessGrantInput, DocumentSummaryItem } from '@v1-docstor/contracts';
import type { BulkAction } from '@/components/shared/bulk-action-bar';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import { ApiRequestError } from '@/lib/api-client';
import { archiveDocuments, shareDocuments } from '@/lib/document-api-client';
import { downloadDocumentZip } from '@/lib/download-document-zip';
import type { DocumentMoves } from './use-document-moves';
import { refreshDocumentViews } from './refresh-document-views';

type Command =
  | { kind: 'share'; grant: CreateDocumentAccessGrantInput }
  | { kind: 'archive'; reason: string }
  | { kind: 'download' };
type Request = { command: Command; documents: DocumentSummaryItem[] };

export function useBulkDocumentActions(moves: DocumentMoves) {
  const { message } = App.useApp();
  const { tenantId, userProfileId, getAccessToken, handleApiError, stepUpOpen, setStepUpOpen } =
    useTenantApi();
  const qc = useQueryClient();
  const [dialog, setDialog] = useState<{
    kind: 'share' | 'archive';
    documents: DocumentSummaryItem[];
  }>();
  const download = useRef<AbortController | null>(null);
  useEffect(() => () => download.current?.abort(), []);
  const { selected } = moves;
  const disabledReasons = {
    move: moves.canMoveAll ? undefined : 'Select movable documents with the same ownership.',
    share: selected.every((d) => d.canShare)
      ? undefined
      : 'You need permission to grant access to every selected document.',
    download: selected.every((d) => d.canDownload)
      ? undefined
      : 'Each document needs an available file and download permission.',
    archive: selected.every((d) => d.canArchive)
      ? undefined
      : 'You need archive permission for every document. Already archived documents cannot be archived again.',
  };
  const mutation = useMutation({
    mutationFn: async ({ command, documents }: Request) => {
      if (!tenantId || !documents.length)
        throw new Error('Select documents in an active workspace.');
      if (command.kind === 'download') {
        const controller = new AbortController();
        download.current = controller;
        await downloadDocumentZip(documents, tenantId, getAccessToken, controller.signal);
        return;
      }
      const documentIds = documents.map((d) => d.id);
      const token = await getAccessToken();
      return command.kind === 'archive'
        ? archiveDocuments(token, tenantId, { documentIds, reason: command.reason })
        : shareDocuments(token, tenantId, { documentIds, grant: command.grant });
    },
    onSuccess: (_, request) => {
      const {
        documents,
        command: { kind },
      } = request;
      const ids = documents.map((d) => d.id);
      if (kind !== 'download') refreshDocumentViews(qc, tenantId, userProfileId, { kind, ids });
      const label = ids.length === 1 ? '1 document' : `${ids.length} documents`;
      message.success(
        kind === 'download'
          ? 'ZIP download started.'
          : kind === 'share'
            ? `Access granted to ${label}.`
            : `Archived ${label}.`,
      );
      setDialog(undefined);
      moves.done();
    },
    onError: (error) => {
      if (error instanceof ApiRequestError && error.code === 'MFA_VERIFICATION_REQUIRED') {
        setStepUpOpen(true);
        return;
      }
      if (error.name !== 'AbortError') handleApiError(error, 'Unable to complete this action.');
    },
  });
  function start(kind: BulkAction) {
    if (mutation.isPending || !selected.length || disabledReasons[kind]) return;
    if (kind === 'move') moves.open(selected);
    else if (kind === 'download') mutation.mutate({ command: { kind }, documents: selected });
    else setDialog({ kind, documents: selected });
  }
  return {
    start,
    disabledReasons,
    dialog,
    close: () => setDialog(undefined),
    busy: mutation.isPending ? mutation.variables.command.kind : undefined,
    submit: (command: Command) => {
      if (dialog && !mutation.isPending) mutation.mutate({ command, documents: dialog.documents });
    },
    stepUpOpen,
    cancelStepUp: () => setStepUpOpen(false),
    verified: () => {
      setStepUpOpen(false);
      if (mutation.variables) mutation.mutate(mutation.variables);
    },
  };
}
