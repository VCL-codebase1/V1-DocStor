import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from '../src/schema/index.js';
import {
  createDatabasePool,
  dbAllocateDocumentNumber,
  dbGetDocumentById,
  dbGetMemberEffectiveClearanceRank,
  dbReconcileTenantStorage,
  dbReleaseStorageReservation,
  dbReserveTenantStorage,
  dbSeedTenantDocumentDefaults,
  loadExternalEnvFile,
  withTenantContext,
  type DatabasePool,
} from '../src/index.js';

loadExternalEnvFile();

const runtimeUrl = process.env.DATABASE_URL;
const migrationUrl = process.env.DATABASE_MIGRATION_URL;
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseSecretKey = process.env.SUPABASE_SECRET_KEY;

if (!runtimeUrl || !migrationUrl) {
  throw new Error('DATABASE_URL and DATABASE_MIGRATION_URL must be set.');
}

describe('V1-DocStor Migration 0009 Document Management & Private Storage (Live Supabase)', () => {
  let adminPool: DatabasePool;
  let appPool: DatabasePool;
  const stamp = Date.now();
  const tenantAId = randomUUID();
  const tenantBId = randomUUID();
  const userAId = randomUUID();
  const userAAuthId = randomUUID();
  const memAId = randomUUID();
  const libAId = randomUUID();
  const libBId = randomUUID();
  const folderRootId = randomUUID();
  const folderChildId = randomUUID();
  const docAId = randomUUID();
  const versionAId = randomUUID();
  const fileAId = randomUUID();
  const uploadSessionId = randomUUID();

  beforeAll(async () => {
    adminPool = createDatabasePool(migrationUrl, { max: 4 });
    appPool = createDatabasePool(runtimeUrl, { max: 12 });
    const adminDb = drizzle(adminPool, { schema });

    await adminDb.execute(sql`
      INSERT INTO app.tenants (id, display_name, legal_name, slug, tenant_type, status, country_code)
      VALUES
        (${tenantAId}::uuid, 'Doc Test A', 'Doc Test A Ltd', ${`doc-it-a-${stamp}`}::text, 'enterprise', 'active', 'GB'),
        (${tenantBId}::uuid, 'Doc Test B', 'Doc Test B Ltd', ${`doc-it-b-${stamp}`}::text, 'enterprise', 'active', 'GB')
    `);
    await adminDb.execute(sql`
      INSERT INTO app.tenant_storage_usage (tenant_id, allocated_quota_bytes, used_bytes, reserved_bytes)
      VALUES
        (${tenantAId}::uuid, 1000::bigint, 0::bigint, 0::bigint),
        (${tenantBId}::uuid, 1000::bigint, 0::bigint, 0::bigint)
    `);
    await adminDb.execute(sql`
      INSERT INTO app.user_profiles (id, auth_user_id, display_name, status)
      VALUES (${userAId}::uuid, ${userAAuthId}::uuid, 'Doc IT User A', 'active')
    `);
    await adminDb.execute(sql`
      INSERT INTO app.tenant_memberships (id, tenant_id, user_profile_id, membership_type, status)
      VALUES (${memAId}::uuid, ${tenantAId}::uuid, ${userAId}::uuid, 'employee', 'active')
    `);
    await dbSeedTenantDocumentDefaults(adminDb, tenantAId);
    await dbSeedTenantDocumentDefaults(adminDb, tenantBId);

    await adminDb.execute(sql`
      INSERT INTO app.document_libraries (id, tenant_id, ownership_scope, name, created_by_user_id)
      VALUES
        (${libAId}::uuid, ${tenantAId}::uuid, 'tenant', 'Library A', ${userAId}::uuid),
        (${libBId}::uuid, ${tenantBId}::uuid, 'tenant', 'Library B', ${userAId}::uuid)
    `);
    await adminDb.execute(sql`
      INSERT INTO app.folders (id, tenant_id, library_id, parent_folder_id, name, created_by_user_id)
      VALUES
        (${folderRootId}::uuid, ${tenantAId}::uuid, ${libAId}::uuid, NULL, 'Root', ${userAId}::uuid),
        (${folderChildId}::uuid, ${tenantAId}::uuid, ${libAId}::uuid, ${folderRootId}::uuid, 'Child', ${userAId}::uuid)
    `);
  }, 30000);

  afterAll(async () => {
    const adminDb = drizzle(adminPool, { schema });
    try {
      await adminDb.execute(
        sql`DELETE FROM app.storage_reservations WHERE tenant_id IN (${tenantAId}::uuid, ${tenantBId}::uuid)`,
      );
      await adminDb.execute(
        sql`DELETE FROM app.upload_sessions WHERE tenant_id IN (${tenantAId}::uuid, ${tenantBId}::uuid)`,
      );
      await adminDb.execute(
        sql`DELETE FROM app.document_files WHERE tenant_id IN (${tenantAId}::uuid, ${tenantBId}::uuid)`,
      );
      await adminDb.execute(
        sql`DELETE FROM app.document_versions WHERE tenant_id IN (${tenantAId}::uuid, ${tenantBId}::uuid)`,
      );
      await adminDb.execute(
        sql`DELETE FROM app.documents WHERE tenant_id IN (${tenantAId}::uuid, ${tenantBId}::uuid)`,
      );
      await adminDb.execute(
        sql`DELETE FROM app.folders WHERE tenant_id IN (${tenantAId}::uuid, ${tenantBId}::uuid)`,
      );
      await adminDb.execute(
        sql`DELETE FROM app.document_libraries WHERE tenant_id IN (${tenantAId}::uuid, ${tenantBId}::uuid)`,
      );
      await adminDb.execute(
        sql`DELETE FROM app.membership_clearances WHERE tenant_id IN (${tenantAId}::uuid, ${tenantBId}::uuid)`,
      );
      await adminDb.execute(
        sql`DELETE FROM app.numbering_sequences WHERE tenant_id IN (${tenantAId}::uuid, ${tenantBId}::uuid)`,
      );
      await adminDb.execute(
        sql`DELETE FROM app.document_numbering_configs WHERE tenant_id IN (${tenantAId}::uuid, ${tenantBId}::uuid)`,
      );
      await adminDb.execute(
        sql`DELETE FROM app.document_categories WHERE tenant_id IN (${tenantAId}::uuid, ${tenantBId}::uuid)`,
      );
      await adminDb.execute(
        sql`DELETE FROM app.document_classifications WHERE tenant_id IN (${tenantAId}::uuid, ${tenantBId}::uuid)`,
      );
      await adminDb.execute(
        sql`DELETE FROM app.tenant_storage_usage WHERE tenant_id IN (${tenantAId}::uuid, ${tenantBId}::uuid)`,
      );
      await adminDb.execute(
        sql`DELETE FROM app.tenant_memberships WHERE tenant_id IN (${tenantAId}::uuid, ${tenantBId}::uuid)`,
      );
      await adminDb.execute(sql`DELETE FROM app.user_profiles WHERE id = ${userAId}::uuid`);
      await adminDb.execute(
        sql`DELETE FROM app.tenants WHERE id IN (${tenantAId}::uuid, ${tenantBId}::uuid)`,
      );
    } finally {
      await appPool.end();
      await adminPool.end();
    }
  }, 30000);

  it('enforces RLS fail-closed cross-tenant isolation on document_libraries', async () => {
    const rows = await withTenantContext(
      appPool,
      { tenantId: tenantAId, userId: userAId },
      async (tx) => {
        const r = await tx.execute(sql`SELECT id FROM app.document_libraries ORDER BY id`);
        return r.rows as Array<{ id: string }>;
      },
    );
    expect(rows.map((r) => r.id)).toEqual([libAId]);
  });

  it('blocks folder hierarchy cycles via concurrency-safe trigger', async () => {
    let cycleErr = '';
    try {
      await withTenantContext(appPool, { tenantId: tenantAId, userId: userAId }, async (tx) => {
        await tx.execute(sql`
          UPDATE app.folders SET parent_folder_id = ${folderChildId}::uuid
          WHERE id = ${folderRootId}::uuid
        `);
      });
    } catch (e) {
      const err = e as { message?: string; cause?: { message?: string } };
      cycleErr = `${err.message ?? ''} ${err.cause?.message ?? ''}`;
    }
    expect(cycleErr).toMatch(/cycle/i);
  });

  it('allocates strictly unique sequential document numbers under parallel concurrency', async () => {
    const seqs = await Promise.all(
      Array.from({ length: 8 }, () =>
        withTenantContext(appPool, { tenantId: tenantAId, userId: userAId }, (tx) =>
          dbAllocateDocumentNumber(tx, tenantAId, 'CONC:TEST'),
        ),
      ),
    );
    const unique = new Set(seqs.map((n) => n.toString()));
    expect(unique.size).toBe(8);
  });

  it('enforces atomic storage quota reservations and restores capacity on release', async () => {
    const catRes = await withTenantContext(
      appPool,
      { tenantId: tenantAId, userId: userAId },
      async (tx) => {
        const c = await tx.execute(
          sql`SELECT id FROM app.document_categories WHERE tenant_id = ${tenantAId}::uuid AND code = 'POL' LIMIT 1`,
        );
        const cl = await tx.execute(
          sql`SELECT id FROM app.document_classifications WHERE tenant_id = ${tenantAId}::uuid AND code = 'internal' LIMIT 1`,
        );
        return {
          catId: (c.rows[0] as { id: string }).id,
          clsId: (cl.rows[0] as { id: string }).id,
        };
      },
    );

    await withTenantContext(appPool, { tenantId: tenantAId, userId: userAId }, async (tx) => {
      await tx.execute(sql`
        INSERT INTO app.documents (id, tenant_id, ownership_scope, library_id, category_id, classification_id, owner_membership_id, reference, title, created_by_user_id, updated_by_user_id)
        VALUES (${docAId}::uuid, ${tenantAId}::uuid, 'tenant', ${libAId}::uuid, ${catRes.catId}::uuid, ${catRes.clsId}::uuid, ${memAId}::uuid, 'IT-POL-0001', 'Quota Test Doc', ${userAId}::uuid, ${userAId}::uuid)
      `);
      await tx.execute(sql`
        INSERT INTO app.document_versions (id, tenant_id, document_id, major_version, minor_version, revision_reason, created_by_user_id)
        VALUES (${versionAId}::uuid, ${tenantAId}::uuid, ${docAId}::uuid, 0, 1, 'Initial', ${userAId}::uuid)
      `);
      await tx.execute(sql`
        INSERT INTO app.document_files (id, tenant_id, document_id, version_id, bucket_name, object_key, original_filename, file_extension, declared_mime_type, declared_size_bytes, uploaded_by_user_id)
        VALUES (${fileAId}::uuid, ${tenantAId}::uuid, ${docAId}::uuid, ${versionAId}::uuid, 'document-quarantine', ${`${tenantAId}/${docAId}/${versionAId}/${fileAId}`}::text, 'q.pdf', 'pdf', 'application/pdf', 700, ${userAId}::uuid)
      `);
      await tx.execute(sql`
        INSERT INTO app.upload_sessions (id, tenant_id, document_id, version_id, file_id, bucket_name, object_key, declared_size_bytes, initiated_by_user_id, expires_at)
        VALUES (${uploadSessionId}::uuid, ${tenantAId}::uuid, ${docAId}::uuid, ${versionAId}::uuid, ${fileAId}::uuid, 'document-quarantine', ${`${tenantAId}/${docAId}/${versionAId}/${fileAId}`}::text, 700, ${userAId}::uuid, now() + interval '15 minutes')
      `);
      await dbReserveTenantStorage(tx, {
        tenantId: tenantAId,
        uploadSessionId,
        fileId: fileAId,
        bytes: 700,
        expiresAt: new Date(Date.now() + 900_000),
      });
    });

    let quotaErr = '';
    try {
      await withTenantContext(appPool, { tenantId: tenantAId, userId: userAId }, async (tx) => {
        await dbReserveTenantStorage(tx, {
          tenantId: tenantAId,
          uploadSessionId: randomUUID(),
          fileId: randomUUID(),
          bytes: 500,
          expiresAt: new Date(Date.now() + 900_000),
        });
      });
    } catch (e) {
      const err = e as { message?: string; cause?: { message?: string } };
      quotaErr = `${err.message ?? ''} ${err.cause?.message ?? ''}`;
    }
    expect(quotaErr).toMatch(/STORAGE_QUOTA_EXCEEDED/);

    await withTenantContext(appPool, { tenantId: tenantAId, userId: userAId }, async (tx) => {
      await dbReleaseStorageReservation(tx, tenantAId, uploadSessionId, 'released');
      const rec = await dbReconcileTenantStorage(tx, tenantAId);
      expect(rec.reservedBytes).toBe('0');
      expect(rec.usedBytes).toBe('0');
    });

    const crossRead = await withTenantContext(
      appPool,
      { tenantId: tenantBId, userId: userAId },
      (tx) => dbGetDocumentById(tx, tenantAId, docAId),
    );
    expect(crossRead).toBeNull();

    const rank = await withTenantContext(appPool, { tenantId: tenantAId, userId: userAId }, (tx) =>
      dbGetMemberEffectiveClearanceRank(tx, {
        tenantId: tenantAId,
        membershipId: memAId,
        ownershipScope: 'tenant',
        companyId: null,
        departmentId: null,
      }),
    );
    expect(rank).toBe(2);
  });

  it('verifies private Supabase Storage buckets reject anonymous access', async () => {
    if (!supabaseUrl || !supabaseSecretKey) return;
    for (const bucket of ['document-quarantine', 'document-files']) {
      const metaRes = await fetch(`${supabaseUrl}/storage/v1/bucket/${bucket}`, {
        headers: { Authorization: `Bearer ${supabaseSecretKey}`, apikey: supabaseSecretKey },
      });
      expect(metaRes.status).toBe(200);
      const meta = (await metaRes.json()) as { public: boolean };
      expect(meta.public).toBe(false);

      const anonRes = await fetch(`${supabaseUrl}/storage/v1/object/public/${bucket}/probe.pdf`);
      expect(anonRes.status).toBeGreaterThanOrEqual(400);
    }
  });
});
