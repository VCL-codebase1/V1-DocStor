import { DocumentDetailView } from '@/components/documents/detail/document-detail-view';

export default async function DocumentAccessPage({
  params,
}: {
  params: Promise<{ documentId: string }>;
}) {
  const { documentId } = await params;
  return <DocumentDetailView documentId={documentId} initialTab="access" />;
}
