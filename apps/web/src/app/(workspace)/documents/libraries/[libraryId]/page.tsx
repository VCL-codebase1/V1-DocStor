import { LibraryDetailView } from '@/components/documents/libraries/library-detail-view';

export default async function LibraryDetailPage({
  params,
}: {
  params: Promise<{ libraryId: string }>;
}) {
  const { libraryId } = await params;
  return <LibraryDetailView libraryId={libraryId} />;
}
