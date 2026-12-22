import type { documentListQuerySchema, DocumentListQuery } from '@v1-docstor/contracts';

export function readLibraryLocation(
  params: URLSearchParams,
  schema: typeof documentListQuerySchema,
  personal?: DocumentListQuery['personal'],
) {
  const parsed = schema
    .omit({ report: true, rootOnly: true, companyId: true, personal: true })
    .safeParse(Object.fromEntries(params));
  const {
    libraryId,
    folderId,
    search,
    categoryId,
    classificationId,
    includeArchived,
    page,
    pageSize,
    ...filters
  } = parsed.success ? parsed.data : schema.parse({});
  return {
    libraryId,
    folderId: libraryId ? (folderId ?? null) : null,
    search,
    categoryId,
    classificationId,
    includeArchived,
    page,
    pageSize,
    filters: { ...filters, personal },
    viewMode: params.get('view') === 'grid' ? ('grid' as const) : ('list' as const),
    fromLibrary: params.get('fromLibrary') === 'true',
  };
}

export function libraryReturnTo(
  path: string,
  query: Partial<DocumentListQuery>,
  grid: boolean,
  fromLibrary: boolean,
) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value && key !== 'rootOnly' && key !== 'report') params.set(key, String(value));
  }
  if (grid) params.set('view', 'grid');
  if (fromLibrary) params.set('fromLibrary', 'true');
  return (path === '/favourites' ? '/favourites' : '/documents') + '?' + params.toString();
}
