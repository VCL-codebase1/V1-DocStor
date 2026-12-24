import { expect, test } from '@playwright/test';
import { libraryReturnTo, readLibraryLocation } from '../src/hooks/documents/library-location';

test('returning from document details preserves a nested library view', async () => {
  const { documentListQuerySchema } = await import('@v1-docstor/contracts');
  const query = {
    libraryId: '11111111-1111-4111-8111-111111111111',
    folderId: '22222222-2222-4222-8222-222222222222',
    search: 'T & C',
    reference: 'SOP',
    page: 3,
    pageSize: 10,
    includeArchived: true,
  };
  const url = new URL(libraryReturnTo('/documents', query, true, true), 'https://example.invalid');
  expect(url.pathname).toBe('/documents');
  expect(readLibraryLocation(url.searchParams, documentListQuerySchema)).toMatchObject({
    libraryId: query.libraryId,
    folderId: query.folderId,
    search: query.search,
    filters: { reference: 'SOP' },
    page: 3,
    pageSize: 10,
    viewMode: 'grid',
    fromLibrary: true,
    includeArchived: true,
  });
});
test('favourites return links stay internal and ignore malformed destinations', async () => {
  const { documentListQuerySchema } = await import('@v1-docstor/contracts');
  const params = new URLSearchParams('folderId=invalid&view=grid');
  expect(readLibraryLocation(params, documentListQuerySchema, 'favourites')).toMatchObject({
    folderId: null,
    filters: { personal: 'favourites' },
  });
  expect(libraryReturnTo('/favourites', { page: 2 }, false, false)).toBe('/favourites?page=2');
  expect(libraryReturnTo('//example.invalid', { page: 1 }, false, false)).toBe('/documents?page=1');
});
