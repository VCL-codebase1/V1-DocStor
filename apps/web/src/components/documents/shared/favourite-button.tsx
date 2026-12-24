'use client';
import { Button } from 'antd';
import { StarFilled, StarOutlined } from '@ant-design/icons';
import { useFavourite } from '@/hooks/documents/use-documents';
import type { DocumentSummaryItem } from '@v1-docstor/contracts';
export function FavouriteButton({ doc }: { doc: DocumentSummaryItem }) {
  const mutation = useFavourite(doc.id);
  const favourite = mutation.isPending ? mutation.variables : doc.favourite;
  const action = favourite ? 'Remove favourite' : 'Add favourite';
  return (
    <Button
      type="text"
      title={action}
      aria-label={action + ' ' + doc.reference}
      aria-pressed={Boolean(favourite)}
      aria-busy={mutation.isPending}
      disabled={mutation.isPending}
      icon={favourite ? <StarFilled /> : <StarOutlined />}
      onClick={() => mutation.mutate(!doc.favourite)}
    />
  );
}
