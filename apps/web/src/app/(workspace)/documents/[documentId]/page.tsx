import { DocumentDetailView } from '@/components/documents/detail/document-detail-view';

export default async function DocumentDetailPage({
  params,
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
  params: Promise<{ documentId: string }>;
}) {
  const { documentId } = await params;
  return (
    <DocumentDetailView
      documentId={documentId}
      initialTab={(await searchParams).tab === 'approval' ? 'approval' : 'overview'}
    />
  );
}
