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
  const ids = moves.selected.map((d) => d.id);
  return (
    <>
      {grid && moves.available.length > 0 && (
        <Checkbox
          aria-label={`Select ${doc.title}`}
          disabled={!moves.selectable(doc)}
          checked={ids.includes(doc.id)}
          onChange={(e) =>
            moves.select(e.target.checked ? [...ids, doc.id] : ids.filter((id) => id !== doc.id))
          }
        />
      )}
      {doc.canMove && (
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
      )}
    </>
  );
}
