import { DocumentLibraryView } from '@/components/documents/document-library-view';
export default async function DocumentLibraryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { search, personal } = await searchParams;
  return (
    <DocumentLibraryView
      search={typeof search === 'string' ? search.slice(0, 160) : ''}
      personal={
        personal === 'recent' || personal === 'owned' || personal === 'favourites'
          ? personal
          : undefined
      }
    />
  );
}
