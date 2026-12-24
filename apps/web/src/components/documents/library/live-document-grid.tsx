'use client';
import { FavouriteButton } from '../shared/favourite-button';

import type { DocumentMoves } from '@/hooks/documents/use-document-moves';
import { MoveMenu } from '../move/move-actions';
import Link from 'next/link';
import { Card } from 'antd';
import { FileTextOutlined } from '@ant-design/icons';
import type { DocumentSummaryItem } from '@v1-docstor/contracts';
import {
  ClassificationBadge,
  LifecycleStatusBadge,
  ProcessingStatusBadge,
} from '@/components/documents/shared/document-badges';
import { BRAND_COLORS } from '@/theme/brand-theme';

export function LiveDocumentGrid({
  moves,
  returnTo,
  documents,
}: {
  moves: DocumentMoves;
  returnTo: string;
  documents: DocumentSummaryItem[];
}) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {documents.map((doc) => (
        <div key={doc.id} {...moves.dragProps(doc)}>
          <MoveMenu moves={moves} doc={doc} grid />
          <FavouriteButton doc={doc} />
          <Link
            draggable={!doc.canMove}
            href={{ pathname: `/documents/${doc.id}`, query: { returnTo } }}
            className="no-underline"
          >
            <Card hoverable size="small" className=" border-[#E8E4DD]">
              <div className="flex items-start gap-2.5">
                <FileTextOutlined
                  style={{ fontSize: 20, color: BRAND_COLORS.brownPrimary, marginTop: 2 }}
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13.5px] font-semibold text-[#29251F]">
                    {doc.title}
                  </div>
                  <div className="text-[11.5px] text-[#5F5F5F]">
                    {doc.reference} · {doc.latestVersionLabel ?? 'v0.1'}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    <ClassificationBadge code={doc.classificationCode} />
                    <LifecycleStatusBadge status={doc.lifecycleStatus} />
                    <ProcessingStatusBadge status={doc.latestFileProcessingStatus} />
                  </div>
                </div>
              </div>
            </Card>
          </Link>
        </div>
      ))}
    </div>
  );
}
