import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from '../src/schema/index.js';
import {
  createDatabasePool,
  dbAllocateDocumentNumber,
  dbLockDocumentSelection,
  dbShareSelection,
  dbArchiveSelection,
  dbGetActiveDocumentGrant,
  dbLockMoveTarget,
  dbApplyDocumentMove,
  dbListTenantDocumentAuditEvents,
  dbClaimNextDocumentProcessingJob,
  dbEnqueueDocumentJob,
  dbGetDocumentById,
  dbGetDocumentDashboardStats,
  dbGetMemberEffectiveClearanceRank,
  dbListAuthorisedDocuments,
  dbTouchPersonalDocument,
  dbGetTenantCounts,
  dbListTenantAuditEvents,
  visibleAuditDocument,
  dbListDocumentCategories,
  dbListFolders,
  dbListLibraries,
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
  const recipientId = randomUUID();
  const recipientMembership = randomUUID();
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
      VALUES (${userAId}::uuid, ${userAAuthId}::uuid, 'Doc IT User A', 'active'),(${recipientId}::uuid,${randomUUID()}::uuid,'Doc IT Recipient','active')
    `);
    await adminDb.execute(sql`
      INSERT INTO app.tenant_memberships (id, tenant_id, user_profile_id, membership_type, status)
      VALUES (${memAId}::uuid, ${tenantAId}::uuid, ${userAId}::uuid, 'employee', 'active'),(${recipientMembership}::uuid,${tenantAId}::uuid,${recipientId}::uuid,'employee','active')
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
        sql`DELETE FROM app.personal_documents WHERE tenant_id=${tenantAId}::uuid`,
      );
      await adminDb.execute(
        sql`DELETE FROM app.workspace_setup_dismissals WHERE tenant_id=${tenantAId}::uuid`,
      );
      await adminDb.execute(
        sql`DELETE FROM app.workspace_setup WHERE tenant_id=${tenantAId}::uuid`,
      );
      await adminDb.execute(
        sql`DELETE FROM app.tenant_clearance_bootstrap WHERE tenant_id IN (${tenantAId}::uuid, ${tenantBId}::uuid)`,
      );
      await adminDb.execute(
        sql`DELETE FROM app.document_processing_jobs WHERE tenant_id IN (${tenantAId}::uuid, ${tenantBId}::uuid)`,
      );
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
      await adminDb.execute(
        sql`DELETE FROM app.user_profiles WHERE id IN (${userAId}::uuid,${recipientId}::uuid)`,
      );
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

  it('allows group documents and only covered subsidiary documents for shared departments', async () => {
    const client = await appPool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('app.current_tenant_id',$1,true),set_config('app.current_user_id',$2,true)",
        [tenantAId, userAId],
      );
      const dep = randomUUID(),
        all = randomUUID(),
        company = randomUUID(),
        other = randomUUID(),
        lib = randomUUID(),
        otherLib = randomUUID();
      await client.query(
        "INSERT INTO app.departments(id,tenant_id,name,code,coverage) VALUES($1,$2,'Group HR','GROUP_HR','selected'),($3,$2,'Group Finance','GROUP_FIN','all')",
        [dep, tenantAId, all],
      );
      await client.query(
        "INSERT INTO app.companies(id,tenant_id,display_name,legal_name,company_code,country_code) VALUES($1,$2,'One','One','CO1','NG'),($3,$2,'Two','Two','CO2','NG')",
        [company, tenantAId, other],
      );
      await client.query(
        'INSERT INTO app.department_coverage(tenant_id,department_id,company_id) VALUES($1,$2,$3)',
        [tenantAId, dep, company],
      );
      await client.query(
        "INSERT INTO app.document_libraries(id,tenant_id,ownership_scope,company_id,name,created_by_user_id) VALUES($1,$2,'company',$3,'First',$4),($5,$2,'company',$6,'Second',$4)",
        [lib, tenantAId, company, userAId, otherLib, other],
      );
      const create = (dept: string, owner: string | null, library: string) =>
        client.query(
          `INSERT INTO app.documents(tenant_id,ownership_scope,company_id,department_id,library_id,category_id,classification_id,owner_membership_id,reference,title,created_by_user_id,updated_by_user_id)
        SELECT $1,$2,$3,$4,$5,c.id,cl.id,$6,$7,'Shared services test',$8,$8 FROM app.document_categories c JOIN app.document_classifications cl ON cl.tenant_id=c.tenant_id WHERE c.tenant_id=$1 AND c.code='POL' AND cl.code='internal' RETURNING id`,
          [
            tenantAId,
            owner ? 'company' : 'tenant',
            owner,
            dept,
            library,
            memAId,
            'IT-' + randomUUID().toUpperCase(),
            userAId,
          ],
        );
      expect((await create(dep, null, libAId)).rowCount).toBe(1);
      expect((await create(dep, company, lib)).rowCount).toBe(1);
      expect((await create(all, other, otherLib)).rowCount).toBe(1);
      await client.query('SET CONSTRAINTS ALL IMMEDIATE');
      await expect(create(dep, other, otherLib)).rejects.toMatchObject({ code: '23503' });
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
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

  it('verifies private Supabase Storage buckets reject anonymous access on real objects and block overwrite', async () => {
    if (!supabaseUrl || !supabaseSecretKey) return;
    const supabase = createClient(supabaseUrl, supabaseSecretKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const probeKey = `${tenantAId}/it-probe-${stamp}/probe.pdf`;
    const pdfBytes = Buffer.from('%PDF-1.4\n%synthetic storage probe\n%%EOF');

    try {
      const { error: uploadErr } = await supabase.storage
        .from('document-quarantine')
        .upload(probeKey, pdfBytes, { contentType: 'application/pdf', upsert: false });
      expect(uploadErr).toBeNull();

      // Verify bucket metadata and anonymous rejection against the ACTUAL existing object.
      for (const bucket of ['document-quarantine', 'document-files']) {
        const metaRes = await fetch(`${supabaseUrl}/storage/v1/bucket/${bucket}`, {
          headers: { Authorization: `Bearer ${supabaseSecretKey}`, apikey: supabaseSecretKey },
        });
        expect(metaRes.status).toBe(200);
        const meta = (await metaRes.json()) as { public: boolean };
        expect(meta.public).toBe(false);
      }

      const anonPub = await fetch(
        `${supabaseUrl}/storage/v1/object/public/document-quarantine/${probeKey}`,
      );
      expect(anonPub.status).toBeGreaterThanOrEqual(400);

      const anonAuth = await fetch(
        `${supabaseUrl}/storage/v1/object/authenticated/document-quarantine/${probeKey}`,
      );
      expect(anonAuth.status).toBeGreaterThanOrEqual(400);

      // Overwrite attempt with upsert: false must be rejected.
      const { error: overwriteErr } = await supabase.storage
        .from('document-quarantine')
        .upload(probeKey, Buffer.from('%PDF-1.4\noverwrite\n%%EOF'), {
          contentType: 'application/pdf',
          upsert: false,
        });
      expect(overwriteErr).not.toBeNull();

      // Short-lived signed URL serves exact object bytes; tampered token fails.
      const { data: signed, error: signErr } = await supabase.storage
        .from('document-quarantine')
        .createSignedUrl(probeKey, 15);
      expect(signErr).toBeNull();
      expect(signed?.signedUrl).toBeTruthy();

      const dlRes = await fetch(signed!.signedUrl);
      expect(dlRes.status).toBe(200);
      expect(Buffer.from(await dlRes.arrayBuffer()).equals(pdfBytes)).toBe(true);

      const tamperedRes = await fetch(`${signed!.signedUrl}x`);
      expect(tamperedRes.status).toBeGreaterThanOrEqual(400);
    } finally {
      await supabase.storage.from('document-quarantine').remove([probeKey]);
    }
  }, 30000);

  it('prevents concurrent two-connection storage quota over-allocation', async () => {
    const raceDocId = randomUUID();
    const raceVerId = randomUUID();
    const file1 = randomUUID();
    const file2 = randomUUID();
    const sess1 = randomUUID();
    const sess2 = randomUUID();

    await withTenantContext(appPool, { tenantId: tenantAId, userId: userAId }, async (tx) => {
      const cat = await tx.execute(
        sql`SELECT id FROM app.document_categories WHERE tenant_id = ${tenantAId}::uuid AND code = 'POL' LIMIT 1`,
      );
      const cls = await tx.execute(
        sql`SELECT id FROM app.document_classifications WHERE tenant_id = ${tenantAId}::uuid AND code = 'internal' LIMIT 1`,
      );
      await tx.execute(sql`
        INSERT INTO app.documents (id, tenant_id, ownership_scope, library_id, category_id, classification_id, owner_membership_id, reference, title, created_by_user_id, updated_by_user_id)
        VALUES (${raceDocId}::uuid, ${tenantAId}::uuid, 'tenant', ${libAId}::uuid, ${(cat.rows[0] as { id: string }).id}::uuid, ${(cls.rows[0] as { id: string }).id}::uuid, ${memAId}::uuid, 'IT-RACE-0001', 'Quota Race Doc', ${userAId}::uuid, ${userAId}::uuid)
      `);
      await tx.execute(sql`
        INSERT INTO app.document_versions (id, tenant_id, document_id, major_version, minor_version, revision_reason, created_by_user_id)
        VALUES (${raceVerId}::uuid, ${tenantAId}::uuid, ${raceDocId}::uuid, 0, 1, 'Race', ${userAId}::uuid)
      `);
      for (const [fId, sId] of [
        [file1, sess1],
        [file2, sess2],
      ] as const) {
        await tx.execute(sql`
          INSERT INTO app.document_files (id, tenant_id, document_id, version_id, bucket_name, object_key, original_filename, file_extension, declared_mime_type, declared_size_bytes, uploaded_by_user_id)
          VALUES (${fId}::uuid, ${tenantAId}::uuid, ${raceDocId}::uuid, ${raceVerId}::uuid, 'document-quarantine', ${`${tenantAId}/${raceDocId}/${raceVerId}/${fId}`}::text, 'race.pdf', 'pdf', 'application/pdf', 700, ${userAId}::uuid)
        `);
        await tx.execute(sql`
          INSERT INTO app.upload_sessions (id, tenant_id, document_id, version_id, file_id, bucket_name, object_key, declared_size_bytes, initiated_by_user_id, expires_at)
          VALUES (${sId}::uuid, ${tenantAId}::uuid, ${raceDocId}::uuid, ${raceVerId}::uuid, ${fId}::uuid, 'document-quarantine', ${`${tenantAId}/${raceDocId}/${raceVerId}/${fId}`}::text, 700, ${userAId}::uuid, now() + interval '15 minutes')
        `);
      }
    });

    const pool1 = createDatabasePool(runtimeUrl, { max: 1 });
    const pool2 = createDatabasePool(runtimeUrl, { max: 1 });
    try {
      const results = await Promise.allSettled([
        withTenantContext(pool1, { tenantId: tenantAId, userId: userAId }, (tx) =>
          dbReserveTenantStorage(tx, {
            tenantId: tenantAId,
            uploadSessionId: sess1,
            fileId: file1,
            bytes: 700,
            expiresAt: new Date(Date.now() + 900_000),
          }),
        ),
        withTenantContext(pool2, { tenantId: tenantAId, userId: userAId }, (tx) =>
          dbReserveTenantStorage(tx, {
            tenantId: tenantAId,
            uploadSessionId: sess2,
            fileId: file2,
            bytes: 700,
            expiresAt: new Date(Date.now() + 900_000),
          }),
        ),
      ]);
      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      const errText = `${(rejected[0]?.reason as Error)?.message ?? ''} ${(rejected[0]?.reason as { cause?: Error })?.cause?.message ?? ''}`;
      expect(errText).toMatch(/STORAGE_QUOTA_EXCEEDED/);

      await withTenantContext(appPool, { tenantId: tenantAId, userId: userAId }, async (tx) => {
        const rec = await dbReconcileTenantStorage(tx, tenantAId);
        expect(rec.reservedBytes).toBe('700');
        await dbReleaseStorageReservation(tx, tenantAId, sess1, 'released');
        await dbReleaseStorageReservation(tx, tenantAId, sess2, 'released');
        const after = await dbReconcileTenantStorage(tx, tenantAId);
        expect(after.reservedBytes).toBe('0');
      });
    } finally {
      await pool1.end();
      await pool2.end();
    }
  }, 30000);

  it('enforces immutable one-time tenant_clearance_bootstrap under v1_docstor_app', async () => {
    const clearanceId = randomUUID();
    await withTenantContext(appPool, { tenantId: tenantAId, userId: userAId }, async (tx) => {
      const cls = await tx.execute(
        sql`SELECT id FROM app.document_classifications WHERE tenant_id = ${tenantAId}::uuid AND code = 'confidential' LIMIT 1`,
      );
      await tx.execute(sql`
        INSERT INTO app.membership_clearances (id, tenant_id, membership_id, classification_id, scope_type, reason, granted_by_user_id)
        VALUES (${clearanceId}::uuid, ${tenantAId}::uuid, ${memAId}::uuid, ${(cls.rows[0] as { id: string }).id}::uuid, 'tenant', 'Bootstrap IT test', ${userAId}::uuid)
      `);
      await tx.execute(sql`
        INSERT INTO app.tenant_clearance_bootstrap (tenant_id, bootstrapped_by_user_id, bootstrapped_membership_id, target_membership_id, clearance_id, classification_code)
        VALUES (${tenantAId}::uuid, ${userAId}::uuid, ${memAId}::uuid, ${memAId}::uuid, ${clearanceId}::uuid, 'confidential')
      `);
    });

    // Duplicate bootstrap insert must fail with unique constraint (23505).
    let dupCode = '';
    try {
      await withTenantContext(appPool, { tenantId: tenantAId, userId: userAId }, async (tx) => {
        await tx.execute(sql`
          INSERT INTO app.tenant_clearance_bootstrap (tenant_id, bootstrapped_by_user_id, bootstrapped_membership_id, target_membership_id, clearance_id, classification_code)
          VALUES (${tenantAId}::uuid, ${userAId}::uuid, ${memAId}::uuid, ${memAId}::uuid, ${clearanceId}::uuid, 'highly_restricted')
        `);
      });
    } catch (e) {
      const err = e as { code?: string; cause?: { code?: string } };
      dupCode = err.code ?? err.cause?.code ?? '';
    }
    expect(dupCode).toBe('23505');

    // UPDATE and DELETE must be denied (42501) by least-privilege grants.
    let updateCode = '';
    try {
      await withTenantContext(appPool, { tenantId: tenantAId, userId: userAId }, async (tx) => {
        await tx.execute(
          sql`UPDATE app.tenant_clearance_bootstrap SET classification_code = 'public' WHERE tenant_id = ${tenantAId}::uuid`,
        );
      });
    } catch (e) {
      const err = e as { code?: string; cause?: { code?: string } };
      updateCode = err.code ?? err.cause?.code ?? '';
    }
    expect(updateCode).toBe('42501');

    let deleteCode = '';
    try {
      await withTenantContext(appPool, { tenantId: tenantAId, userId: userAId }, async (tx) => {
        await tx.execute(
          sql`DELETE FROM app.tenant_clearance_bootstrap WHERE tenant_id = ${tenantAId}::uuid`,
        );
      });
    } catch (e) {
      const err = e as { code?: string; cause?: { code?: string } };
      deleteCode = err.code ?? err.cause?.code ?? '';
    }
    expect(deleteCode).toBe('42501');
  });

  it('claims pending jobs, recovers stale locks, and fails jobs after max_attempts exhaustion', async () => {
    const jobKey = `it-worker-job-${stamp}`;
    // Keep the synthetic job invisible to a concurrently running development worker.
    await withTenantContext(appPool, { tenantId: tenantAId, userId: userAId }, async (tx) => {
      const jobId = await dbEnqueueDocumentJob(tx, {
        tenantId: tenantAId,
        jobType: 'process_upload',
        idempotencyKey: jobKey,
        payload: { uploadSessionId },
      });
      const claim1 = await dbClaimNextDocumentProcessingJob(tx, 'it-worker-1', 60);
      expect(claim1?.id).toBe(jobId);
      expect(Number(claim1?.attempts)).toBe(1);
      const expire = () =>
        tx.execute(
          sql`UPDATE app.document_processing_jobs SET locked_at=now()-interval '120 seconds',max_attempts=2 WHERE id=${jobId}::uuid AND tenant_id=${tenantAId}::uuid`,
        );
      await expire();
      const claim2 = await dbClaimNextDocumentProcessingJob(tx, 'it-worker-2', 60);
      expect(claim2?.id).toBe(jobId);
      expect(Number(claim2?.attempts)).toBe(2);
      await expire();
      expect(await dbClaimNextDocumentProcessingJob(tx, 'it-worker-3', 60)).toBeNull();
      const r = await tx.execute(
        sql`SELECT status FROM app.document_processing_jobs WHERE id=${jobId}::uuid AND tenant_id=${tenantAId}::uuid`,
      );
      expect(r.rows[0]?.status).toBe('failed');
    });
  });

  it('moves a batch across libraries, into a child and back to root with scoped history', async () => {
    const other = randomUUID(),
      ids = [randomUUID(), randomUUID()];
    await withTenantContext(appPool, { tenantId: tenantAId, userId: userAId }, async (tx) => {
      await tx.execute(sql`SAVEPOINT move_fixture`);
      await tx.execute(sql`INSERT INTO app.document_libraries(id,tenant_id,ownership_scope,name,created_by_user_id)
 VALUES(${other}::uuid,${tenantAId}::uuid,'tenant','Move source',${userAId}::uuid)`);
      const visibility = {
        membershipId: memAId,
        hasTenantRead: true,
        allowedCompanyIds: [],
        allowedDepartmentIds: [],
        canUseExplicitGrants: false,
        tenantClearanceRank: 2,
        companyClearanceRanks: {},
        departmentClearanceRanks: {},
      };
      for (const id of ids) {
        await tx.execute(sql`INSERT INTO app.documents(id,tenant_id,ownership_scope,library_id,category_id,classification_id,owner_membership_id,reference,title,created_by_user_id,updated_by_user_id)
 SELECT ${id}::uuid,c.tenant_id,'tenant',${other}::uuid,c.id,dc.id,${memAId}::uuid,${id}::text,'Move fixture',${userAId}::uuid,${userAId}::uuid
 FROM app.document_categories c JOIN app.document_classifications dc ON dc.tenant_id=c.tenant_id
 WHERE c.tenant_id=${tenantAId}::uuid AND c.code='SOP' AND dc.code='internal'`);
      }
      expect(
        await dbLockDocumentSelection(tx, tenantAId, { ...visibility, hasTenantRead: false }, ids),
      ).toEqual([]);
      expect(await dbLockMoveTarget(tx, tenantAId, other, folderChildId)).toBeUndefined();
      expect(await dbLockMoveTarget(tx, tenantAId, libBId, null)).toBeUndefined();
      for (const folderId of [folderRootId, folderChildId, null]) {
        expect(await dbLockDocumentSelection(tx, tenantAId, visibility, ids)).toHaveLength(2);
        const target = await dbLockMoveTarget(tx, tenantAId, libAId, folderId);
        if (!target) throw new Error('Expected an active destination');
        expect(
          await dbApplyDocumentMove(tx, {
            tenantId: tenantAId,
            actorUserId: userAId,
            ids,
            libraryId: libAId,
            folderId,
            target,
          }),
        ).toBe(2);
        for (const id of ids) {
          expect(await dbGetDocumentById(tx, tenantAId, id)).toMatchObject({
            library_id: libAId,
            folder_id: folderId,
            reference: id,
            owner_membership_id: memAId,
            classification_code: 'internal',
          });
        }
      }
      for (const id of ids) {
        const events = await dbListTenantDocumentAuditEvents(tx, tenantAId, id);
        expect(events).toHaveLength(3);
        expect(events).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              event_type: 'document.moved',
              metadata: {
                fromLibrary: 'Move source',
                fromFolder: null,
                toLibrary: 'Library A',
                toFolder: 'Root',
              },
            }),
          ]),
        );
      }
      const batch = {
        tenantId: tenantAId,
        actorUserId: userAId,
        documentIds: ids,
        correlationId: randomUUID(),
      };
      const grant = {
        granteeMembershipId: recipientMembership,
        canReadMetadata: true,
        canPreview: false,
        canDownload: true,
      };
      expect(
        await dbShareSelection(tx, { ...batch, grant: { ...grant, granteeMembershipId: memAId } }),
      ).toBe(0);
      expect(await dbShareSelection(tx, { ...batch, grant })).toBe(2);
      expect(await dbArchiveSelection(tx, { ...batch, reason: 'Superseded test records' })).toBe(2);
      for (const id of ids) {
        expect(
          await dbGetActiveDocumentGrant(tx, tenantAId, id, recipientMembership),
        ).toMatchObject({ canReadMetadata: true, canPreview: false, canDownload: true });
        expect(await dbGetDocumentById(tx, tenantAId, id)).toMatchObject({
          lifecycle_status: 'archived',
        });
        expect(await dbListTenantDocumentAuditEvents(tx, tenantAId, id)).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ event_type: 'document.archived' }),
            expect.objectContaining({ event_type: 'document.access_grant.created' }),
          ]),
        );
      }
      await tx.execute(sql`ROLLBACK TO SAVEPOINT move_fixture`);
    });
  }, 60000);

  it('prevents confidentiality leakage via library, folder, category, search, and dashboard counts', async () => {
    const confLibId = randomUUID();
    const confFolderId = randomUUID();
    const internalDocId = randomUUID();
    const confDocId = randomUUID();

    await withTenantContext(appPool, { tenantId: tenantAId, userId: userAId }, async (tx) => {
      const cat = await tx.execute(
        sql`SELECT id FROM app.document_categories WHERE tenant_id = ${tenantAId}::uuid AND code = 'SOP' LIMIT 1`,
      );
      const clsInternal = await tx.execute(
        sql`SELECT id FROM app.document_classifications WHERE tenant_id = ${tenantAId}::uuid AND code = 'internal' LIMIT 1`,
      );
      const clsConf = await tx.execute(
        sql`SELECT id FROM app.document_classifications WHERE tenant_id = ${tenantAId}::uuid AND code = 'confidential' LIMIT 1`,
      );
      const catId = (cat.rows[0] as { id: string }).id;
      await tx.execute(sql`
        INSERT INTO app.document_libraries (id, tenant_id, ownership_scope, name, created_by_user_id)
        VALUES (${confLibId}::uuid, ${tenantAId}::uuid, 'tenant', 'Conf Isolation Lib', ${userAId}::uuid)
      `);
      await tx.execute(sql`
        INSERT INTO app.folders (id, tenant_id, library_id, name, created_by_user_id)
        VALUES (${confFolderId}::uuid, ${tenantAId}::uuid, ${confLibId}::uuid, 'Mixed Folder', ${userAId}::uuid)
      `);
      await tx.execute(sql`
        INSERT INTO app.documents (id, tenant_id, ownership_scope, library_id, folder_id, category_id, classification_id, owner_membership_id, reference, title, created_by_user_id, updated_by_user_id)
        VALUES
          (${internalDocId}::uuid, ${tenantAId}::uuid, 'tenant', ${confLibId}::uuid, ${confFolderId}::uuid, ${catId}::uuid, ${(clsInternal.rows[0] as { id: string }).id}::uuid, ${memAId}::uuid, 'IT-CONF-0001', 'Visible Internal SOP', ${userAId}::uuid, ${userAId}::uuid),
          (${confDocId}::uuid, ${tenantAId}::uuid, 'tenant', ${confLibId}::uuid, ${confFolderId}::uuid, ${catId}::uuid, ${(clsConf.rows[0] as { id: string }).id}::uuid, ${memAId}::uuid, 'IT-CONF-0002', 'Secret Executive SOP', ${userAId}::uuid, ${userAId}::uuid)
      `);
    });

    const lowClearanceVis = {
      membershipId: memAId,
      hasTenantRead: true,
      allowedCompanyIds: [],
      allowedDepartmentIds: [],
      canUseExplicitGrants: true,
      tenantClearanceRank: 2,
      companyClearanceRanks: {},
      departmentClearanceRanks: {},
    };

    await withTenantContext(appPool, { tenantId: tenantAId, userId: userAId }, async (tx) => {
      const libs = await dbListLibraries(tx, {
        tenantId: tenantAId,
        includeTenantOwned: true,
        allowedCompanyIds: null,
        visibility: lowClearanceVis,
        search: 'Conf Isolation Lib',
        limit: 10,
        offset: 0,
      });
      expect(libs[0]?.document_count).toBe('1');

      const folders = await dbListFolders(tx, {
        tenantId: tenantAId,
        libraryId: confLibId,
        visibility: lowClearanceVis,
      });
      expect(folders[0]?.document_count).toBe('1');

      const cats = await dbListDocumentCategories(tx, tenantAId, true, lowClearanceVis);
      const sopCat = cats.find((c) => c.code === 'SOP');
      expect(sopCat?.document_count).toBe('1');

      const docs = await dbListAuthorisedDocuments(tx, {
        tenantId: tenantAId,
        ...lowClearanceVis,
        libraryId: confLibId,
        limit: 20,
        offset: 0,
      });
      expect(docs).toHaveLength(1);
      expect(docs[0]?.id).toBe(internalDocId);

      const stats = await dbGetDocumentDashboardStats(tx, {
        tenantId: tenantAId,
        ...lowClearanceVis,
        includeTenantLibraries: true,
        allowedLibraryCompanyIds: null,
      });
      const sopBreakdown = stats.documentsByCategory.find((c) => c.categoryCode === 'SOP');
      expect(sopBreakdown?.count).toBe(1);
      // Total visible across tenantA (excluding confidential doc) must not include confDocId.
      const totalWithoutConf = stats.totalDocuments;
      expect(totalWithoutConf).toBeGreaterThanOrEqual(1);
      const allHighClearance = await dbGetDocumentDashboardStats(tx, {
        tenantId: tenantAId,
        ...lowClearanceVis,
        tenantClearanceRank: 5,
        includeTenantLibraries: true,
        allowedLibraryCompanyIds: null,
      });
      expect(allHighClearance.totalDocuments).toBe(totalWithoutConf + 1);
      const base = { tenantId: tenantAId, ...lowClearanceVis, limit: 10, offset: 0 };
      expect(
        (await dbGetDocumentDashboardStats(tx, { ...base, companyId: randomUUID() }))
          .totalDocuments,
      ).toBe(0);
      const restricted = { ...base, reportScope: { companies: [randomUUID()], departments: [] } };
      expect(await dbListAuthorisedDocuments(tx, restricted)).toEqual([]);
      expect((await dbGetDocumentDashboardStats(tx, restricted)).totalDocuments).toBe(0);
      expect(
        (await dbGetDocumentDashboardStats(tx, { ...base, report: true })).totalDocuments,
      ).toBe(stats.totalDocuments);
      if (process.env.MEASURE_WORKSPACE === 'true') {
        const timings: Record<string, number[]> = {};
        const measure = async (name: string, fn: () => Promise<unknown>) => {
          const samples: number[] = [];
          for (let i = 0; i < 3; i++) {
            const start = performance.now();
            await fn();
            samples.push(Math.round(performance.now() - start));
          }
          timings[name] = samples;
        };
        await measure('search', () =>
          dbListAuthorisedDocuments(tx, { ...base, search: 'IT-CONF-0001' }),
        );
        await measure('dashboard', () => dbGetDocumentDashboardStats(tx, base));
        await measure('report', () => dbGetDocumentDashboardStats(tx, { ...base, report: true }));
        const plan = await tx.execute(
          sql`EXPLAIN (ANALYZE,FORMAT JSON) SELECT id FROM app.documents WHERE tenant_id=${tenantAId}::uuid AND app.document_search_vector(reference,title,description,keywords) @@ websearch_to_tsquery('simple','visible')`,
        );
        const nodes = JSON.stringify(plan.rows).match(/"Node Type":"[^"]+"/g);
        process.stdout.write(
          JSON.stringify({
            timings,
            documents: allHighClearance.totalDocuments,
            visible: stats.totalDocuments,
            nodes,
          }) + '\n',
        );
      }

      for (const search of ['Secret Executive SOP', 'IT-CONF-0002', "' OR 1=1 --", '%_']) {
        expect(await dbListAuthorisedDocuments(tx, { ...base, search })).toEqual([]);
      }
      for (const search of ['it-conf-00', 'Internal Visible', 'IT-CONF-0001']) {
        const hits = await dbListAuthorisedDocuments(tx, { ...base, search });
        expect(hits.map((d) => d.id)).toEqual([internalDocId]);
        expect(hits[0]?.total_count).toBe('1');
      }
      await tx.execute(
        sql`UPDATE app.documents SET keywords=ARRAY['uniquelexeme'] WHERE id=${internalDocId}::uuid AND tenant_id=${tenantAId}::uuid`,
      );
      expect(
        await dbListAuthorisedDocuments(tx, {
          ...base,
          search: 'uniquelexeme',
          ownerMembershipId: memAId,
          documentType: 'controlled',
        }),
      ).toHaveLength(1);
      for (const id of [internalDocId, confDocId]) {
        await dbTouchPersonalDocument(tx, tenantAId, memAId, id, true);
        await dbTouchPersonalDocument(tx, tenantAId, memAId, id, true);
        await dbTouchPersonalDocument(tx, tenantAId, memAId, id);
      }
      for (const personal of ['favourites', 'recent']) {
        expect(
          (await dbListAuthorisedDocuments(tx, { ...base, personal })).map((d) => d.id),
        ).toEqual([internalDocId]);
        expect(
          await dbListAuthorisedDocuments(tx, {
            ...base,
            personal,
            hasTenantRead: false,
            canUseExplicitGrants: false,
          }),
        ).toEqual([]);
        expect(
          await dbListAuthorisedDocuments(tx, { ...base, personal, tenantClearanceRank: 5 }),
        ).toHaveLength(2);
      }
      const dashboard = await dbGetDocumentDashboardStats(tx, base);
      expect(dashboard.metrics.favourites).toBe(1);
      expect(dashboard.recentDocuments.map((doc) => doc.id)).toEqual([internalDocId]);
      expect(
        (await dbGetDocumentDashboardStats(tx, { ...base, report: true })).recentDocuments,
      ).toEqual([]);
      expect(await dbTouchPersonalDocument(tx, tenantAId, memAId, internalDocId, false)).toBe(
        false,
      );
      expect(await dbListAuthorisedDocuments(tx, { ...base, personal: 'favourites' })).toEqual([]);
      expect(
        await dbListTenantAuditEvents(tx, {
          tenantId: tenantAId,
          allowedCompanyIds: null,
          documentPredicate: visibleAuditDocument(lowClearanceVis),
          limit: 10,
          offset: 0,
          resource: 'document',
          category: 'document',
        }),
      ).toEqual([]);
      expect(Number((await dbGetTenantCounts(tx, tenantAId, null)).libraries)).toBeGreaterThan(0);
    });
  });

  it('isolates setup dismissals and personal rows, including concurrent setup writes', async () => {
    const ctx = { tenantId: tenantAId, userId: userAId };
    await Promise.all(
      [1, 2].map(() =>
        withTenantContext(appPool, ctx, (tx) =>
          tx.execute(
            sql`INSERT INTO app.workspace_setup(tenant_id,checklist_version,snapshot) VALUES(${tenantAId}::uuid,1,'{}') ON CONFLICT DO NOTHING`,
          ),
        ),
      ),
    );
    await withTenantContext(appPool, ctx, async (tx) => {
      expect((await tx.execute(sql`SELECT tenant_id FROM app.workspace_setup`)).rows).toHaveLength(
        1,
      );
      await tx.execute(
        sql`INSERT INTO app.workspace_setup_dismissals(tenant_id,membership_id) VALUES(${tenantAId}::uuid,${memAId}::uuid)`,
      );
    });
    for (const other of [
      { ...ctx, userId: randomUUID() },
      { ...ctx, tenantId: tenantBId },
    ]) {
      await withTenantContext(appPool, other, async (tx) => {
        expect((await tx.execute(sql`SELECT * FROM app.personal_documents`)).rows).toEqual([]);
        expect((await tx.execute(sql`SELECT * FROM app.workspace_setup_dismissals`)).rows).toEqual(
          [],
        );
      });
    }
    await expect(
      withTenantContext(appPool, ctx, (tx) =>
        tx.execute(sql`UPDATE app.workspace_setup SET checklist_version=2`),
      ),
    ).rejects.toThrow();
  });
});
