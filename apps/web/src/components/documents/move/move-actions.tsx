'use client';
import { useState } from 'react';
import { Button, Checkbox, Dropdown } from 'antd';
import { FolderOpenOutlined, MoreOutlined } from '@ant-design/icons';
import type { DocumentSummaryItem } from '@v1-docstor/contracts';
import type { DocumentMoves } from '@/hooks/documents/use-document-moves';
import { MoveDialog } from './move-dialog';

export function DocumentMoveButton({ doc }: { doc: DocumentSummaryItem }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  if (!doc.canMove) return null;
  return (
    <>
      <Button icon={<FolderOpenOutlined aria-hidden="true" />} onClick={() => setOpen(true)}>
        Move to…
      </Button>
      {open && <MoveDialog request={{ documents: [doc] }} done={close} close={close} />}
    </>
  );
}

export function MoveMenu({
  moves,
  doc,
  grid = false,
}: {
  moves: DocumentMoves;
  doc: DocumentSummaryItem;
  grid?: boolean;
}) {
  if (!doc.canMove) return null;
  const ids = moves.selected.map((d) => d.id);
  return (
    <>
      {grid && (
        <Checkbox
          aria-label={`Select ${doc.title}`}
          disabled={!moves.compatible(doc)}
          checked={ids.includes(doc.id)}
          onChange={(e) =>
            moves.select(e.target.checked ? [...ids, doc.id] : ids.filter((id) => id !== doc.id))
          }
        />
      )}
      <Dropdown
        trigger={['click']}
        menu={{
          items: [
            { key: 'move', label: 'Move to…', icon: <FolderOpenOutlined aria-hidden="true" /> },
          ],
          onClick: () => moves.open([doc]),
        }}
      >
        <Button type="text" aria-label={`Actions for ${doc.title}`} icon={<MoreOutlined />} />
      </Dropdown>
    </>
  );
}

export function MoveSelection({ moves, canDrag }: { moves: DocumentMoves; canDrag: boolean }) {
  const { selected, available } = moves;
  const sameOwner = available.every(
    (d) =>
      d.companyId === available[0]?.companyId && d.ownershipScope === available[0]?.ownershipScope,
  );
  if (!available.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 py-1 text-sm">
      {selected.length ? (
        <>
          <Button
            icon={<FolderOpenOutlined aria-hidden="true" />}
            onClick={() => moves.open(selected)}
          >
            Move selected ({selected.length})
          </Button>
          <Button type="link" onClick={() => moves.select([])}>
            Clear selection
          </Button>
        </>
      ) : null}
      {!sameOwner
        ? 'Select documents with the same ownership to move together.'
        : canDrag
          ? 'Drag documents to a folder or use Move to… in the actions menu.'
          : 'Use the actions menu or select documents to move together.'}
      {moves.request && (
        <MoveDialog request={moves.request} done={moves.done} close={moves.close} />
      )}
    </div>
  );
}
