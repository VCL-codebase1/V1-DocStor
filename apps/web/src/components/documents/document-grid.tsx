'use client';

import { Card, Checkbox } from 'antd';
import { FileTypeBadge } from '@/components/shared/brand-icons';
import { ClassificationBadge, StatusBadge } from '@/components/shared/status-badge';
import type { LibraryDocument } from '@/types/presentation';

interface DocumentGridProps {
  documents: LibraryDocument[];
  selectedIds: string[];
  onToggleSelect: (id: string) => void;
}

export function DocumentGrid({ documents, selectedIds, onToggleSelect }: DocumentGridProps) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {documents.map((doc) => {
        const isSelected = selectedIds.includes(doc.id);
        return (
          <Card
            key={doc.id}
            style={{
              borderColor: isSelected ? '#764E01' : undefined,
              backgroundColor: isSelected ? '#FDF8EE' : undefined,
            }}
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <FileTypeBadge kind={doc.fileKind} size={34} />
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-[#29251F]">{doc.title}</div>
                  <div className="text-xs text-[#5F5F5F]">
                    {doc.reference} · {doc.revision}
                  </div>
                </div>
              </div>
              <Checkbox
                checked={isSelected}
                aria-label={`Select ${doc.reference}`}
                onChange={() => onToggleSelect(doc.id)}
              />
            </div>

            <div className="mb-3 flex flex-wrap items-center gap-2">
              <StatusBadge status={doc.status} />
              <ClassificationBadge level={doc.classification} />
            </div>

            <div className="flex items-center justify-between border-t border-[#F1EDE5] pt-2.5 text-xs text-[#5F5F5F]">
              <span className="truncate">{doc.companyName}</span>
              <span>{doc.lastModifiedLabel}</span>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
