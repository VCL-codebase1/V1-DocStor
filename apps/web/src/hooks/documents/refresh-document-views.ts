import type { QueryClient } from '@tanstack/react-query';

// Reconcile active views in the background after a confirmed mutation. Leave unrelated
// configuration, member lookups and other workspaces alone.
export function refreshDocumentViews(
  client: QueryClient,
  tenantId: string | null,
  userProfileId: string,
  change:
    | { kind: 'registered' }
    | { kind: 'move'; ids: string[] }
    | { kind: 'document'; id: string }
    | { kind: 'library' }
    | { kind: 'folder'; libraryId: string | undefined },
) {
  void client.invalidateQueries({
    queryKey: ['documents', tenantId, userProfileId],
    predicate: ({ queryKey }) => {
      const [, , , view, id] = queryKey;
      if ((view === 'detail' || view === 'activity') && change.kind === 'move')
        return change.ids.includes(String(id));
      if (view === 'activity' && change.kind === 'document') return id === change.id;
      if (view === 'folders') return change.kind !== 'folder' || id === change.libraryId;
      if (view === 'detail')
        return change.kind === 'document' ? id === change.id : change.kind !== 'registered';
      return view === 'libraries' || view === 'library' || view === 'list';
    },
  });
  if (change.kind === 'move')
    void client.invalidateQueries({ queryKey: ['tenant', tenantId, userProfileId, 'audit'] });
  if (change.kind !== 'folder') {
    void client.invalidateQueries({
      queryKey: ['tenant', tenantId, userProfileId, 'dashboard-overview'],
    });
  }
}
