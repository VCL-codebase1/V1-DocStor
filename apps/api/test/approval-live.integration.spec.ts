import { randomUUID } from 'node:crypto';
import {
  sql,
  createDatabasePool,
  withTransaction,
  type DatabaseClient,
  dbGetDocumentById,
  dbListDocumentVersions,
  listActiveRoleAssignments,
} from '@v1-docstor/database';
import type { DatabaseService } from '../src/modules/database/database.service.js';
import type { AuthenticatedPrincipal } from '../src/modules/auth/auth.types.js';
import { MyAccessController } from '../src/modules/tenant-admin/my-access.controller.js';
import { TenantScopeService } from '../src/modules/tenant-admin/tenant-scope.service.js';
import { DocumentAccessService } from '../src/modules/documents/document-access.service.js';
import { publish } from '../src/modules/documents/approvals/publication.js';
import { ApprovalsService } from '../src/modules/documents/approvals/approvals.service.js';

it('isolates a synthetic workflow, validates actors, publishes only the chosen revision and rolls back', async () => {
  if (
    process.env.APP_ENV !== 'development' ||
    !process.env.DATABASE_URL ||
    !process.env.DATABASE_MIGRATION_URL
  )
    throw new Error('Development test database required');
  const pool = createDatabasePool(process.env.DATABASE_MIGRATION_URL, { max: 1 });
  const rollback = new Error('rollback approval fixture');
  const runtimePool = createDatabasePool(process.env.DATABASE_URL, { max: 1 });
  const t = randomUUID();
  const created: string[] = [];
  try {
    const { author, hr, md, reader, lib, doc, versionId } = await withTransaction(
      pool,
      async (db) => {
        const lib = randomUUID(),
          doc = randomUUID(),
          role = randomUUID(),
          versionId = randomUUID();
        await db.execute(
          sql`INSERT INTO app.tenants(id,display_name,legal_name,slug,tenant_type,status,country_code) VALUES(${t},'Approval Test','Approval Test',${'ap-' + t},'enterprise','active','NG')`,
        );
        await db.execute(sql`SELECT app.seed_tenant_document_defaults(${t})`);
        await db.execute(
          sql`INSERT INTO app.roles(id,tenant_id,code,name) VALUES(${role},${t},'workflow_test','Approval fixture')`,
        );
        await db.execute(
          sql`INSERT INTO app.role_permissions(tenant_id,role_id,permission_code) SELECT ${t},${role},code FROM app.permissions WHERE status='active'`,
        );
        async function actor(name: string) {
          const user = randomUUID(),
            id = randomUUID();
          created.push(user);
          await db.execute(
            sql`INSERT INTO app.user_profiles(id,auth_user_id,display_name,status) VALUES(${user},gen_random_uuid(),${name},'active')`,
          );
          await db.execute(
            sql`INSERT INTO app.tenant_memberships(id,tenant_id,user_profile_id,membership_type,status) VALUES(${id},${t},${user},'employee','active')`,
          );
          await db.execute(
            sql`INSERT INTO app.role_assignments(tenant_id,tenant_membership_id,role_id,scope_type,status,granted_by_user_id) VALUES(${t},${id},${role},'tenant','active',${user})`,
          );
          return {
            id,
            user,
            p: {
              activeTenantId: t,
              identity: { userProfileId: user },
              correlationId: randomUUID(),
            } as AuthenticatedPrincipal,
          };
        }
        const author = await actor('Author'),
          hr = await actor('HR'),
          md = await actor('Executive'),
          reader = await actor('Reader');
        return { author, hr, md, reader, lib, doc, versionId };
      },
    );
    const run = withTransaction(runtimePool, async (db) => {
      await db.execute(
        sql`SELECT set_config('app.current_tenant_id',${t},true),set_config('app.current_user_id',${author.user},true)`,
      );
      await db.execute(
        sql`INSERT INTO app.document_libraries(id,tenant_id,ownership_scope,name,created_by_user_id) VALUES(${lib},${t},'tenant','Approval fixture',${author.user})`,
      );
      await db.execute(sql`INSERT INTO app.documents(id,tenant_id,ownership_scope,library_id,category_id,classification_id,owner_membership_id,reference,title,created_by_user_id,updated_by_user_id)
 SELECT ${doc},${t},'tenant',${lib},c.id,l.id,${author.id},'TEST-001','Test document',${author.user},${author.user} FROM app.document_categories c JOIN app.document_classifications l ON l.tenant_id=c.tenant_id AND l.security_rank=2 WHERE c.tenant_id=${t} LIMIT 1`);
      async function revision(id: string, n: number) {
        await db.execute(
          sql`INSERT INTO app.document_versions(id,tenant_id,document_id,major_version,minor_version,revision_reason,created_by_user_id) VALUES(${id},${t},${doc},1,${n},'Synthetic test revision',${author.user})`,
        );
        await db.execute(sql`INSERT INTO app.document_files(tenant_id,document_id,version_id,bucket_name,object_key,original_filename,file_extension,declared_mime_type,declared_size_bytes,uploaded_by_user_id,processing_status,scan_status,is_promoted)
 VALUES(${t},${doc},${id},'test',${randomUUID()},'fixture.pdf','pdf','application/pdf',80,${author.user},'available','clean',true)`);
      }
      await revision(versionId, 0);

      const runtime = {
        isConfigured: () => true,
        withTenantContext: async (
          tenantId: string,
          fn: (db: DatabaseClient) => Promise<unknown>,
          uid: string,
        ) => {
          await db.execute(
            sql`SELECT set_config('app.current_tenant_id',${tenantId},true),set_config('app.current_user_id',${uid},true)`,
          );
          return fn(db);
        },
      } as unknown as DatabaseService;
      const service = new ApprovalsService(
        new TenantScopeService(runtime),
        new DocumentAccessService(),
      );
      const settings = {
        companyId: null,
        departmentId: null,
        categoryId: null,
        canPublish: true,
        active: true,
        reason: 'Synthetic appointment',
      };
      await service.configure(author.p, {
        ...settings,
        membershipId: md.id,
        level: 100,
        oversight: true,
      });
      await service.configure(author.p, {
        ...settings,
        membershipId: hr.id,
        level: 50,
        oversight: false,
      });
      expect((await service.configuration(author.p)).authorities).toHaveLength(2);
      const personal = new MyAccessController(new TenantScopeService(runtime));
      const executive = await personal.getMyAccess(md.p);
      expect(executive.authority).toMatchObject({ level: 100, oversight: true, canPublish: true });
      expect(executive.roles).toHaveLength(1);
      expect(executive.roles[0]?.permissions).toContainEqual(
        expect.objectContaining({ code: 'document:read', description: expect.any(String) }),
      );
      expect((await personal.getMyAccess(hr.p)).authority).toMatchObject({
        level: 50,
        oversight: false,
      });
      const own = await personal.getMyAccess(author.p);
      expect(own.authority).toBeNull();
      expect(own.roles[0]?.assignmentId).not.toBe(executive.roles[0]?.assignmentId);
      expect(
        (await listActiveRoleAssignments(db, { tenantId: t, membershipId: author.id })).map(
          (row) => row.assignmentId,
        ),
      ).toEqual(own.roles.map((row) => row.assignmentId));
      const base = {
        ruleId: null,
        versionId,
        participants: [hr.id],
        dueAt: null,
        effectiveAt: null,
        message: 'Review this',
      };
      const req = await service.submit(author.p, doc, base);
      expect((await service.list(hr.p)).assigned[0]?.id).toBe(req.id);
      expect((await service.list(md.p)).oversight).toHaveLength(1);
      await expect(
        service.decide(reader.p, doc, {
          requestId: req.id,
          turn: 1,
          action: 'approve',
          reason: '',
        }),
      ).rejects.toThrow('Controlled document not found.');
      await service.decide(hr.p, doc, {
        requestId: req.id,
        turn: 1,
        action: 'forward',
        targetId: md.id,
        reason: 'Requires executive sign-off',
      });
      await expect(
        service.decide(hr.p, doc, { requestId: req.id, turn: 1, action: 'approve', reason: '' }),
      ).rejects.toThrow('Controlled document not found.');
      await expect(
        service.decide(md.p, doc, { requestId: req.id, turn: 1, action: 'approve', reason: '' }),
      ).rejects.toThrow('changed');
      await service.decide(md.p, doc, {
        requestId: req.id,
        turn: 2,
        action: 'approve',
        reason: '',
      });
      expect((await service.panel(author.p, doc)).history[0]?.action).toBe('published');
      const replacement = randomUUID();
      await revision(replacement, 1);
      expect((await dbGetDocumentById(db, t, doc))?.latest_version_id).toBe(versionId);
      expect(await dbListDocumentVersions(db, t, doc, reader.id)).toHaveLength(1);
      await expect(
        service.submit(md.p, doc, { ...base, versionId: replacement, participants: [md.id] }),
      ).rejects.toThrow('Self-approval');
      const rule = await service.configure(author.p, {
        companyId: null,
        categoryId: null,
        mode: 'direct',
        policy: 'independent',
        steps: [],
      });
      const second = await service.submit(md.p, doc, {
        ...base,
        versionId: replacement,
        participants: [hr.id, md.id],
        ruleId: rule.id,
      });
      await service.decide(hr.p, doc, {
        requestId: second.id,
        turn: 1,
        action: 'recommend',
        reason: 'Reviewed',
      });
      await expect(
        service.decide(md.p, doc, { requestId: second.id, turn: 2, action: 'approve', reason: '' }),
      ).rejects.toThrow('justification');
      await service.decide(md.p, doc, {
        requestId: second.id,
        turn: 2,
        action: 'approve',
        reason: 'Independent review complete',
      });
      expect((await service.list(md.p)).executiveDecisions[0]?.id).toBe(second.id);
      expect((await dbGetDocumentById(db, t, doc))?.latest_version_id).toBe(replacement);
      expect((await service.list(reader.p)).executiveDecisions[0]?.id).toBe(second.id);
      const returned = randomUUID();
      await revision(returned, 2);
      const third = await service.submit(author.p, doc, {
        ...base,
        ruleId: rule.id,
        versionId: returned,
      });
      const hrAppointment = { ...settings, membershipId: hr.id, level: 50, oversight: false };
      await service.configure(author.p, { ...hrAppointment, active: false });
      await expect(
        service.decide(hr.p, doc, { requestId: third.id, turn: 1, action: 'approve', reason: '' }),
      ).rejects.toThrow('unavailable');
      await service.configure(author.p, hrAppointment);
      await service.decide(hr.p, doc, {
        requestId: third.id,
        turn: 1,
        action: 'return',
        reason: 'Please update the dates',
      });
      expect((await service.panel(author.p, doc)).canSubmit).toBe(false);
      expect(
        (await service.list(author.p)).sent.some(
          (row) => row.id === third.id && row.state === 'revision_required',
        ),
      ).toBe(true);
      const scheduled = randomUUID();
      await revision(scheduled, 3);
      const fourth = await service.submit(author.p, doc, {
        ...base,
        ruleId: rule.id,
        versionId: scheduled,
        effectiveAt: new Date(Date.now() + 86400000).toISOString(),
      });
      await service.decide(hr.p, doc, {
        requestId: fourth.id,
        turn: 1,
        action: 'approve',
        reason: 'Updated as requested',
      });
      await publish(db, t, doc, fourth.id);
      expect((await dbGetDocumentById(db, t, doc))?.latest_version_id).toBe(replacement);
      expect(
        (
          await db.execute(
            sql`SELECT 1 FROM app.document_processing_jobs WHERE tenant_id=${t} AND job_type='publish_revision' AND payload->>'requestId'=${fourth.id}`,
          )
        ).rows,
      ).toHaveLength(1);
      await db.execute(
        sql`UPDATE app.approval_requests SET effective_at=now() WHERE tenant_id=${t} AND id=${fourth.id}`,
      );
      await service.configure(author.p, { ...hrAppointment, active: false });
      await expect(publish(db, t, doc, fourth.id)).rejects.toThrow('no longer eligible');
      await service.configure(author.p, hrAppointment);
      await publish(db, t, doc, fourth.id);
      await publish(db, t, doc, fourth.id);
      expect((await dbGetDocumentById(db, t, doc))?.latest_version_id).toBe(scheduled);
      expect(
        (await service.panel(author.p, doc)).history.filter((e) => e.action === 'published'),
      ).toHaveLength(3);
      // Check a member with two company links, a group department and no active roles.
      await runtime.withTenantContext(
        t,
        async (tx) => {
          const company = randomUUID(),
            other = randomUUID(),
            department = randomUUID();
          await tx.execute(sql`INSERT INTO app.companies(id,tenant_id,display_name,legal_name,company_code,company_type,status,country_code,timezone)
        VALUES (${company},${t},'Main','Main','MAIN','holding','active','NG','Africa/Lagos'),
         (${other},${t},'Branch','Branch','BR','operating_company','active','NG','Africa/Lagos')`);
          await tx.execute(sql`INSERT INTO app.company_memberships(tenant_id,tenant_membership_id,company_id,is_primary,job_title)
        VALUES (${t},${reader.id},${company},true,'Analyst'),(${t},${reader.id},${other},false,null)`);
          await tx.execute(sql`INSERT INTO app.departments(id,tenant_id,name,code,coverage)
         VALUES (${department},${t},'Finance','FIN','all')`);
          await tx.execute(sql`INSERT INTO app.department_memberships(tenant_id,tenant_membership_id,department_id)
         VALUES (${t},${reader.id},${department})`);
          await tx.execute(
            sql`UPDATE app.role_assignments SET expires_at=now() WHERE tenant_id=${t} AND tenant_membership_id=${reader.id}`,
          );
        },
        author.user,
      );
      expect(await personal.getMyAccess(reader.p)).toMatchObject({
        companies: [
          { name: 'Main', primary: true, jobTitle: 'Analyst' },
          { name: 'Branch', primary: false },
        ],
        roles: [],
        groupDepartments: ['Finance'],
        authority: null,
      });
      expect((await personal.getMyAccess(author.p)).companies).toEqual([]);
      throw rollback;
    });
    await run.catch((err) => {
      if (err !== rollback) throw err;
    });
  } finally {
    await runtimePool.end();
    try {
      await withTransaction(pool, async (db) => {
        for (const table of [
          'role_assignments',
          'role_permissions',
          'roles',
          'document_numbering_configs',
          'document_categories',
          'document_classifications',
          'tenant_memberships',
          'tenant_settings',
          'tenant_storage_usage',
        ]) {
          await db.execute(sql`DELETE FROM app.${sql.identifier(table)} WHERE tenant_id=${t}`);
        }
        for (const user of created)
          await db.execute(sql`DELETE FROM app.user_profiles WHERE id=${user}`);
        await db.execute(sql`DELETE FROM app.tenants WHERE id=${t}`);
      });
    } finally {
      await pool.end();
    }
  }
}, 240000);
