import { ForbiddenException } from '@nestjs/common';
import type { DatabaseClient } from '@v1-docstor/database';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import type { DatabaseService } from '../database/database.service.js';
import { MyAccessController } from './my-access.controller.js';
import { readMyAccess } from './my-access.query.js';
import { TenantScopeService, type TenantScopedAuthority } from './tenant-scope.service.js';

describe('My Access', () => {
  it('requires a selected workspace and a linked identity before opening a transaction', async () => {
    const scope = new TenantScopeService({ isConfigured: () => true } as DatabaseService);
    const controller = new MyAccessController(scope);
    for (const [activeTenantId, userProfileId] of [
      [null, 'user'],
      ['tenant', null],
    ]) {
      const principal = { activeTenantId, identity: { userProfileId } } as AuthenticatedPrincipal;
      await expect(controller.getMyAccess(principal)).rejects.toThrow(ForbiddenException);
    }
  });
  it('binds the workspace, membership and user from the verified context and fails closed for an inactive member', async () => {
    const auth = {
      tenantId: 'workspace',
      membershipId: 'member',
      actorUserId: 'actor',
    } as TenantScopedAuthority;
    const db = {
      execute: async (query: { queryChunks: unknown[] }) => {
        expect(query.queryChunks.filter((part) => typeof part === 'string')).toEqual([
          'workspace',
          'member',
          'actor',
        ]);
        return { rows: [] };
      },
    } as unknown as DatabaseClient;
    await expect(readMyAccess(db, auth)).rejects.toThrow(ForbiddenException);
  });
});
