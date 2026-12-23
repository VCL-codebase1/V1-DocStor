'use client';
import { useRef, useState, type DragEvent } from 'react';
import type { DocumentListQuery, DocumentSummaryItem } from '@v1-docstor/contracts';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import type { MoveRequest } from './use-move-destination';

export function useDocumentMoves(
  items: DocumentSummaryItem[],
  libraryId?: string,
  query?: Partial<DocumentListQuery>,
) {
  const { tenantId, userProfileId, contextKey } = useTenantApi();
  // Keep checkboxes tied to the current page and filters, not the order of its rows.
  // Pending operations still belong to the specific set of rows they started with.
  const selectionScope = JSON.stringify([tenantId, userProfileId, contextKey, libraryId, query]);
  const scope = JSON.stringify([selectionScope, items.map((d) => d.id)]);
  const [selection, setSelection] = useState<{ scope: string; ids: string[] }>();
  const [pending, setPending] = useState<{ scope: string; request: MoveRequest }>();
  const drag = useRef<{ scope: string; documents: DocumentSummaryItem[] } | null>(null);
  const [hover, setHover] = useState<string | null>();
  const selectable = (d: DocumentSummaryItem) =>
    Boolean(d.canMove || d.canDownload || d.canArchive || d.canShare);
  const available = items.filter(selectable);
  const selected = available.filter(
    (d) => selection?.scope === selectionScope && selection.ids.includes(d.id),
  );
  if (selection && selection.ids.length !== selected.length) {
    // A removed or newly restricted document must not get reselected if it reappears.
    setSelection(
      selected.length ? { scope: selectionScope, ids: selected.map((row) => row.id) } : undefined,
    );
  }
  const first = selected[0];
  const canMoveAll =
    !!first &&
    selected.every(
      (d) =>
        d.canMove && first.companyId === d.companyId && first.ownershipScope === d.ownershipScope,
    );
  const select = (ids: string[]) => setSelection({ scope: selectionScope, ids: ids.slice(0, 100) });
  const open = (documents: DocumentSummaryItem[], target?: MoveRequest['target']) =>
    setPending({ scope, request: { documents, target } });
  function resetDrag() {
    drag.current = null;
    setHover(undefined);
  }
  function dragProps(doc: DocumentSummaryItem) {
    if (!doc.canMove || !libraryId || (selected.includes(doc) && !canMoveAll)) return {};
    return {
      draggable: true,
      onDragStart: (event: DragEvent) => {
        drag.current = { scope, documents: selected.includes(doc) ? selected : [doc] };
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('application/x-docstor-move', 'move');
      },
      onDragEnd: resetDrag,
    };
  }
  function dropProps(folderId: string | null) {
    return {
      style:
        hover === folderId
          ? { outline: '2px solid var(--ant-color-primary, currentColor)' }
          : undefined,
      onDragOver: (event: DragEvent) => {
        if (drag.current?.scope !== scope) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        setHover(folderId);
      },
      onDragLeave: () => setHover(undefined),
      onDrop: (event: DragEvent) => {
        if (!libraryId || drag.current?.scope !== scope) return;
        event.preventDefault();
        open(drag.current.documents, { libraryId, folderId });
        resetDrag();
      },
    };
  }
  return {
    available,
    selected,
    selectable,
    canMoveAll,
    scope,
    select,
    open,
    dragProps,
    dropProps,
    request: pending?.scope === scope ? pending.request : undefined,
    close: () => setPending(undefined),
    done: () => {
      setPending(undefined);
      setSelection(undefined);
    },
  };
}
export type DocumentMoves = ReturnType<typeof useDocumentMoves>;
