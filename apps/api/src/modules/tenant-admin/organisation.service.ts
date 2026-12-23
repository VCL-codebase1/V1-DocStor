import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  BranchListQuery,
  BranchSummaryItem,
  BranchType,
  CompanyListQuery,
  CompanySummaryItem,
  CompanyType,
  CreateBranchInput,
  CreateCompanyInput,
  CreateDepartmentInput,
  DepartmentListQuery,
  DepartmentSummaryItem,
  OrganisationStatus,
  PaginatedResponse,
  UpdateBranchInput,
  UpdateCompanyInput,
  UpdateDepartmentInput,
} from '@v1-docstor/contracts';
import {
  and,
  branches,
  companies,
  companySettings,
  dbGetCompany,
  sql,
  departmentCoverage,
  sqlUuidArray,
  type DatabaseClient,
  dbListBranches,
  dbListCompanies,
  dbListDepartments,
  dbRecordTenantAuditEvent,
  departments,
  eq,
  type DbBranchRow,
  type DbCompanyRow,
  type DbDepartmentRow,
} from '@v1-docstor/database';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import { TenantScopeService, translateTenantDbError } from './tenant-scope.service.js';

async function saveCoverage(
  db: DatabaseClient,
  tenantId: string,
  departmentId: string,
  ids: string[],
) {
  const valid = await db.execute(
    sql`SELECT id FROM app.companies WHERE tenant_id=${tenantId}::uuid AND id=ANY(${sqlUuidArray(ids)}) AND status='active' FOR SHARE`,
  );
  if (!ids.length || valid.rows.length !== ids.length)
    throw new BadRequestException('Choose active companies in this workspace.');
  await db
    .insert(departmentCoverage)
    .values(ids.map((companyId) => ({ tenantId, departmentId, companyId })));
}

function mapCompany(row: DbCompanyRow): CompanySummaryItem {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    parentCompanyId: row.parent_company_id,
    parentCompanyName: row.parent_company_name,
    displayName: row.display_name,
    legalName: row.legal_name,
    companyCode: row.company_code,
    description: row.description,
    registrationReference: row.registration_reference,
    companyType: row.company_type as CompanyType,
    status: row.status as OrganisationStatus,
    countryCode: row.country_code,
    timezone: row.timezone,
    departmentCount: Number(row.department_count),
    branchCount: Number(row.branch_count),
    activeMemberCount: Number(row.active_member_count),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

function mapDepartment(row: DbDepartmentRow): DepartmentSummaryItem {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    companyId: row.company_id,
    companyName: row.company_name,
    scope: row.company_id ? 'company' : 'group',
    coverage: row.coverage,
    coveredCompanies: row.covered_companies,
    parentDepartmentId: row.parent_department_id,
    parentDepartmentName: row.parent_department_name,
    name: row.name,
    code: row.code,
    description: row.description,
    status: row.status as OrganisationStatus,
    memberCount: Number(row.member_count),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

function mapBranch(row: DbBranchRow): BranchSummaryItem {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    companyId: row.company_id,
    companyName: row.company_name,
    name: row.name,
    code: row.code,
    branchType: row.branch_type as BranchType,
    timezone: row.timezone,
    addressMetadata: row.address_metadata ?? {},
    status: row.status as OrganisationStatus,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

@Injectable()
export class OrganisationService {
  constructor(
    @Inject(TenantScopeService)
    private readonly scope: TenantScopeService,
  ) {}

  // ===========================================================================
  // Companies
  // ===========================================================================

  async listCompanies(
    principal: AuthenticatedPrincipal,
    query: CompanyListQuery,
  ): Promise<PaginatedResponse<CompanySummaryItem>> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const allowedCompanyIds = this.scope.getAuthorisedCompanyIdsFor(
        auth,
        'organisation:read',
        'organisation:manage',
        'company:create',
        'company:update',
        'company:manage_lifecycle',
      );
      const offset = (query.page - 1) * query.pageSize;
      const rows = await dbListCompanies(db, {
        tenantId: auth.tenantId,
        allowedCompanyIds,
        search: query.search,
        status: query.status,
        parentCompanyId: query.parentCompanyId,
        limit: query.pageSize,
        offset,
      });
      return {
        items: rows.map(mapCompany),
        total: Number(rows[0]?.total_count ?? 0),
        page: query.page,
        pageSize: query.pageSize,
      };
    });
  }

  async getCompany(
    principal: AuthenticatedPrincipal,
    companyId: string,
  ): Promise<CompanySummaryItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      await this.scope.assertCompanyPermission(
        db,
        auth,
        companyId,
        'company',
        companyId,
        'organisation:read',
        'organisation:manage',
        'company:update',
        'company:manage_lifecycle',
      );
      const row = await dbGetCompany(db, auth.tenantId, companyId);
      if (!row) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Company not found.' });
      }
      return mapCompany(row);
    });
  }

  async createCompany(
    principal: AuthenticatedPrincipal,
    input: CreateCompanyInput,
  ): Promise<CompanySummaryItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      await this.scope.assertTenantPermission(
        db,
        auth,
        'company',
        null,
        'company:create',
        'organisation:manage',
      );

      if (input.parentCompanyId) {
        const parent = await dbGetCompany(db, auth.tenantId, input.parentCompanyId);
        if (!parent) {
          throw new BadRequestException({
            code: 'INVALID_REFERENCE',
            message: 'Selected parent company does not exist in this tenant.',
          });
        }
      }

      try {
        const [created] = await db
          .insert(companies)
          .values({
            tenantId: auth.tenantId,
            parentCompanyId: input.parentCompanyId ?? null,
            displayName: input.displayName,
            legalName: input.legalName,
            companyCode: input.companyCode,
            description: input.description ?? null,
            registrationReference: input.registrationReference ?? null,
            companyType: input.companyType,
            status: 'active',
            countryCode: input.countryCode,
            timezone: input.timezone,
          })
          .returning();

        if (!created) {
          throw new BadRequestException({
            code: 'VALIDATION_FAILED',
            message: 'Unable to create company.',
          });
        }

        await db
          .insert(companySettings)
          .values({
            tenantId: auth.tenantId,
            companyId: created.id,
          })
          .onConflictDoNothing();

        await dbRecordTenantAuditEvent(db, {
          tenantId: auth.tenantId,
          actorUserId: auth.actorUserId,
          eventType: 'company.created',
          targetEntityType: 'company',
          targetEntityId: created.id,
          outcome: 'success',
          correlationId: auth.correlationId,
          metadata: { company_id: created.id, company_code: created.companyCode },
          afterState: {
            displayName: created.displayName,
            companyCode: created.companyCode,
            companyType: created.companyType,
            parentCompanyId: created.parentCompanyId,
          },
        });

        const full = await dbGetCompany(db, auth.tenantId, created.id);
        return mapCompany(full!);
      } catch (err) {
        translateTenantDbError(err, 'Unable to create company.');
      }
    });
  }

  async updateCompany(
    principal: AuthenticatedPrincipal,
    companyId: string,
    input: UpdateCompanyInput,
  ): Promise<CompanySummaryItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      await this.scope.assertCompanyPermission(
        db,
        auth,
        companyId,
        'company',
        companyId,
        'company:update',
        'organisation:manage',
      );

      const existing = await dbGetCompany(db, auth.tenantId, companyId);
      if (!existing) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Company not found.' });
      }
      if (existing.status === 'archived') {
        throw new ConflictException({
          code: 'INVALID_LIFECYCLE',
          message: 'Archived companies cannot be edited.',
        });
      }

      if (input.parentCompanyId !== undefined && input.parentCompanyId !== null) {
        if (input.parentCompanyId === companyId) {
          throw new ConflictException({
            code: 'HIERARCHY_CYCLE_DETECTED',
            message: 'A company cannot be its own parent.',
          });
        }
        const parent = await dbGetCompany(db, auth.tenantId, input.parentCompanyId);
        if (!parent) {
          throw new BadRequestException({
            code: 'INVALID_REFERENCE',
            message: 'Selected parent company does not exist in this tenant.',
          });
        }
      }

      try {
        const patch: Record<string, unknown> = { updatedAt: new Date() };
        if (input.displayName !== undefined) patch.displayName = input.displayName;
        if (input.legalName !== undefined) patch.legalName = input.legalName;
        if (input.companyCode !== undefined) patch.companyCode = input.companyCode;
        if (input.description !== undefined) patch.description = input.description;
        if (input.registrationReference !== undefined)
          patch.registrationReference = input.registrationReference;
        if (input.companyType !== undefined) patch.companyType = input.companyType;
        if (input.parentCompanyId !== undefined) patch.parentCompanyId = input.parentCompanyId;
        if (input.countryCode !== undefined) patch.countryCode = input.countryCode;
        if (input.timezone !== undefined) patch.timezone = input.timezone;

        await db
          .update(companies)
          .set(patch)
          .where(and(eq(companies.tenantId, auth.tenantId), eq(companies.id, companyId)));

        await dbRecordTenantAuditEvent(db, {
          tenantId: auth.tenantId,
          actorUserId: auth.actorUserId,
          eventType: 'company.updated',
          targetEntityType: 'company',
          targetEntityId: companyId,
          outcome: 'success',
          correlationId: auth.correlationId,
          metadata: { company_id: companyId },
          beforeState: {
            displayName: existing.display_name,
            companyCode: existing.company_code,
            parentCompanyId: existing.parent_company_id,
          },
          afterState: { ...input },
        });

        const updated = await dbGetCompany(db, auth.tenantId, companyId);
        return mapCompany(updated!);
      } catch (err) {
        translateTenantDbError(err, 'Unable to update company.');
      }
    });
  }

  async transitionCompanyStatus(
    principal: AuthenticatedPrincipal,
    companyId: string,
    targetStatus: 'suspended' | 'active' | 'archived',
    reason: string,
  ): Promise<CompanySummaryItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      await this.scope.assertTenantPermission(
        db,
        auth,
        'company',
        companyId,
        'company:manage_lifecycle',
        'organisation:manage',
      );
      const existing = await dbGetCompany(db, auth.tenantId, companyId);
      if (!existing) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Company not found.' });
      }
      if (existing.status === 'archived') {
        throw new ConflictException({
          code: 'INVALID_LIFECYCLE',
          message: 'Archived companies cannot transition status.',
        });
      }
      if (
        targetStatus === 'active' &&
        existing.status !== 'suspended' &&
        existing.status !== 'inactive'
      ) {
        throw new ConflictException({
          code: 'INVALID_LIFECYCLE',
          message: 'Only suspended or inactive companies can be reactivated.',
        });
      }

      await db
        .update(companies)
        .set({ status: targetStatus, updatedAt: new Date() })
        .where(and(eq(companies.tenantId, auth.tenantId), eq(companies.id, companyId)));

      const eventType =
        targetStatus === 'suspended'
          ? 'company.suspended'
          : targetStatus === 'active'
            ? 'company.reactivated'
            : 'company.archived';

      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType,
        targetEntityType: 'company',
        targetEntityId: companyId,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: { company_id: companyId, reason },
        beforeState: { status: existing.status },
        afterState: { status: targetStatus },
      });

      const updated = await dbGetCompany(db, auth.tenantId, companyId);
      return mapCompany(updated!);
    });
  }

  // ===========================================================================
  // Departments
  // ===========================================================================

  async listDepartments(
    principal: AuthenticatedPrincipal,
    query: DepartmentListQuery,
  ): Promise<PaginatedResponse<DepartmentSummaryItem>> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      if (query.companyId) {
        await this.scope.assertCompanyPermission(
          db,
          auth,
          query.companyId,
          'department',
          null,
          'organisation:read',
          'organisation:manage',
          'department:create',
          'department:update',
          'department:manage_lifecycle',
        );
      }

      const allowedCompanyIds = this.scope.getAuthorisedCompanyIdsFor(
        auth,
        'organisation:read',
        'organisation:manage',
        'department:create',
        'department:update',
        'department:manage_lifecycle',
      );
      const offset = (query.page - 1) * query.pageSize;
      const rows = await dbListDepartments(db, {
        tenantId: auth.tenantId,
        allowedCompanyIds,
        allowedDepartmentIds: auth.authorisedDepartmentIds,
        companyId: query.companyId,
        scope: query.scope,
        status: query.status,
        search: query.search,
        limit: query.pageSize,
        offset,
      });
      return {
        items: rows.map(mapDepartment),
        total: Number(rows[0]?.total_count ?? 0),
        page: query.page,
        pageSize: query.pageSize,
      };
    });
  }

  async getDepartment(
    principal: AuthenticatedPrincipal,
    departmentId: string,
  ): Promise<DepartmentSummaryItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const [row] = await db
        .select()
        .from(departments)
        .where(and(eq(departments.tenantId, auth.tenantId), eq(departments.id, departmentId)))
        .limit(1);
      if (!row) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Department not found.' });
      }
      if (
        !this.scope.hasDepartmentPermission(
          auth,
          row.companyId,
          row.id,
          'organisation:read',
          'organisation:manage',
          'department:update',
          'department:manage_lifecycle',
        )
      ) {
        await this.scope.assertOwnerPermission(
          db,
          auth,
          row.companyId,
          'department',
          row.id,
          'organisation:read',
        );
      }
      const list = await dbListDepartments(db, {
        tenantId: auth.tenantId,
        allowedCompanyIds: null,
        departmentId,
        limit: 100,
        offset: 0,
      });
      const matched = list.find((item) => item.id === departmentId);
      if (!matched) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Department not found.' });
      }
      return mapDepartment(matched);
    });
  }

  async createDepartment(
    principal: AuthenticatedPrincipal,
    input: CreateDepartmentInput,
  ): Promise<DepartmentSummaryItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      await this.scope.assertOwnerPermission(
        db,
        auth,
        input.companyId,
        'department',
        null,
        'department:create',
        'organisation:manage',
      );

      if (input.companyId && !(await dbGetCompany(db, auth.tenantId, input.companyId))) {
        throw new BadRequestException({
          code: 'INVALID_REFERENCE',
          message: 'Company does not exist in this tenant.',
        });
      }

      if (input.parentDepartmentId) {
        const [parent] = await db
          .select()
          .from(departments)
          .where(
            and(
              eq(departments.tenantId, auth.tenantId),
              sql`${departments.companyId} IS NOT DISTINCT FROM ${input.companyId ?? null}::uuid`,
              eq(departments.id, input.parentDepartmentId),
            ),
          )
          .limit(1);
        if (!parent) {
          throw new BadRequestException({
            code: 'INVALID_REFERENCE',
            message: 'Parent department must belong to the same company and tenant.',
          });
        }
      }

      try {
        const [created] = await db
          .insert(departments)
          .values({
            tenantId: auth.tenantId,
            companyId: input.companyId ?? null,
            coverage: input.coverage ?? null,
            parentDepartmentId: input.parentDepartmentId ?? null,
            name: input.name,
            code: input.code,
            description: input.description ?? null,
            status: 'active',
          })
          .returning();

        if (input.coverage === 'selected')
          await saveCoverage(db, auth.tenantId, created!.id, input.coveredCompanyIds ?? []);
        await dbRecordTenantAuditEvent(db, {
          tenantId: auth.tenantId,
          actorUserId: auth.actorUserId,
          eventType: 'department.created',
          targetEntityType: 'department',
          targetEntityId: created!.id,
          outcome: 'success',
          correlationId: auth.correlationId,
          metadata: { company_id: input.companyId, code: created!.code },
          afterState: {
            name: created!.name,
            code: created!.code,
            companyId: created!.companyId,
            coverage: input.coverage,
            coveredCompanyIds: input.coveredCompanyIds,
            parentDepartmentId: created!.parentDepartmentId,
          },
        });

        const rows = await dbListDepartments(db, {
          tenantId: auth.tenantId,
          allowedCompanyIds: null,
          departmentId: created!.id,
          limit: 1,
          offset: 0,
        });
        return mapDepartment(rows.find((d) => d.id === created!.id)!);
      } catch (err) {
        translateTenantDbError(err, 'Unable to create department.');
      }
    });
  }

  async updateDepartment(
    principal: AuthenticatedPrincipal,
    departmentId: string,
    input: UpdateDepartmentInput,
  ): Promise<DepartmentSummaryItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const [existing] = await db
        .select()
        .from(departments)
        .where(and(eq(departments.tenantId, auth.tenantId), eq(departments.id, departmentId)))
        .limit(1);
      if (!existing) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Department not found.' });
      }
      if (
        !this.scope.hasDepartmentPermission(
          auth,
          existing.companyId,
          existing.id,
          'department:update',
          'organisation:manage',
        )
      ) {
        await this.scope.assertOwnerPermission(
          db,
          auth,
          existing.companyId,
          'department',
          existing.id,
          'department:update',
          'organisation:manage',
        );
      }
      if (input.coverage) {
        await this.scope.assertTenantPermission(
          db,
          auth,
          'department',
          departmentId,
          'organisation:manage',
          'department:update',
        );
        if (existing.companyId)
          throw new BadRequestException('Company departments cannot have group coverage.');
      }
      if (existing.status === 'archived') {
        throw new ConflictException({
          code: 'INVALID_LIFECYCLE',
          message: 'Archived departments cannot be edited.',
        });
      }

      if (input.parentDepartmentId !== undefined && input.parentDepartmentId !== null) {
        if (input.parentDepartmentId === departmentId) {
          throw new ConflictException({
            code: 'HIERARCHY_CYCLE_DETECTED',
            message: 'A department cannot be its own parent.',
          });
        }
        const [parent] = await db
          .select()
          .from(departments)
          .where(
            and(
              eq(departments.tenantId, auth.tenantId),
              sql`${departments.companyId} IS NOT DISTINCT FROM ${existing.companyId}::uuid`,
              eq(departments.id, input.parentDepartmentId),
            ),
          )
          .limit(1);
        if (!parent) {
          throw new BadRequestException({
            code: 'INVALID_REFERENCE',
            message: 'Parent department must belong to the same company and tenant.',
          });
        }
      }

      try {
        const patch: Record<string, unknown> = { updatedAt: new Date() };
        if (input.name !== undefined) patch.name = input.name;
        if (input.code !== undefined) patch.code = input.code;
        if (input.description !== undefined) patch.description = input.description;
        if (input.parentDepartmentId !== undefined)
          patch.parentDepartmentId = input.parentDepartmentId;

        if (input.coverage !== undefined) patch.coverage = input.coverage;
        await db
          .update(departments)
          .set(patch)
          .where(and(eq(departments.tenantId, auth.tenantId), eq(departments.id, departmentId)));

        if (input.coverage) {
          if (input.coverage === 'selected') {
            const linked = await db.execute(
              sql`SELECT 1 FROM app.documents WHERE tenant_id=${auth.tenantId}::uuid AND department_id=${departmentId}::uuid AND company_id IS NOT NULL AND NOT(company_id=ANY(${sqlUuidArray(input.coveredCompanyIds ?? [])})) LIMIT 1`,
            );
            if (linked.rows.length)
              throw new ConflictException(
                'Keep companies whose documents are still managed by this department.',
              );
          }
          await db
            .delete(departmentCoverage)
            .where(
              and(
                eq(departmentCoverage.tenantId, auth.tenantId),
                eq(departmentCoverage.departmentId, departmentId),
              ),
            );
          if (input.coverage === 'selected')
            await saveCoverage(db, auth.tenantId, departmentId, input.coveredCompanyIds ?? []);
        }
        await dbRecordTenantAuditEvent(db, {
          tenantId: auth.tenantId,
          actorUserId: auth.actorUserId,
          eventType: 'department.updated',
          targetEntityType: 'department',
          targetEntityId: departmentId,
          outcome: 'success',
          correlationId: auth.correlationId,
          metadata: { company_id: existing.companyId },
          beforeState: {
            name: existing.name,
            coverage: existing.coverage,
            code: existing.code,
            parentDepartmentId: existing.parentDepartmentId,
          },
          afterState: { ...input },
        });

        const rows = await dbListDepartments(db, {
          tenantId: auth.tenantId,
          allowedCompanyIds: null,
          departmentId,
          limit: 100,
          offset: 0,
        });
        return mapDepartment(rows.find((d) => d.id === departmentId)!);
      } catch (err) {
        translateTenantDbError(err, 'Unable to update department.');
      }
    });
  }

  async transitionDepartmentStatus(
    principal: AuthenticatedPrincipal,
    departmentId: string,
    targetStatus: 'suspended' | 'active' | 'archived',
    reason: string,
  ): Promise<DepartmentSummaryItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const [existing] = await db
        .select()
        .from(departments)
        .where(and(eq(departments.tenantId, auth.tenantId), eq(departments.id, departmentId)))
        .limit(1);
      if (!existing) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Department not found.' });
      }
      await this.scope.assertOwnerPermission(
        db,
        auth,
        existing.companyId,
        'department',
        departmentId,
        'department:manage_lifecycle',
        'organisation:manage',
      );
      if (existing.status === 'archived') {
        throw new ConflictException({
          code: 'INVALID_LIFECYCLE',
          message: 'Archived departments cannot transition status.',
        });
      }

      await db
        .update(departments)
        .set({ status: targetStatus, updatedAt: new Date() })
        .where(and(eq(departments.tenantId, auth.tenantId), eq(departments.id, departmentId)));

      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType:
          targetStatus === 'suspended'
            ? 'department.suspended'
            : targetStatus === 'active'
              ? 'department.reactivated'
              : 'department.archived',
        targetEntityType: 'department',
        targetEntityId: departmentId,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: { company_id: existing.companyId, reason },
        beforeState: { status: existing.status },
        afterState: { status: targetStatus },
      });

      const rows = await dbListDepartments(db, {
        tenantId: auth.tenantId,
        allowedCompanyIds: null,
        departmentId,
        limit: 100,
        offset: 0,
      });
      return mapDepartment(rows.find((d) => d.id === departmentId)!);
    });
  }

  // ===========================================================================
  // Branches
  // ===========================================================================

  async listBranches(
    principal: AuthenticatedPrincipal,
    query: BranchListQuery,
  ): Promise<PaginatedResponse<BranchSummaryItem>> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      if (query.companyId) {
        await this.scope.assertCompanyPermission(
          db,
          auth,
          query.companyId,
          'branch',
          null,
          'organisation:read',
          'organisation:manage',
          'branch:create',
          'branch:update',
          'branch:manage_lifecycle',
        );
      }

      const allowedCompanyIds = this.scope.getAuthorisedCompanyIdsFor(
        auth,
        'organisation:read',
        'organisation:manage',
        'branch:create',
        'branch:update',
        'branch:manage_lifecycle',
      );
      const offset = (query.page - 1) * query.pageSize;
      const rows = await dbListBranches(db, {
        tenantId: auth.tenantId,
        allowedCompanyIds,
        companyId: query.companyId,
        status: query.status,
        search: query.search,
        limit: query.pageSize,
        offset,
      });
      return {
        items: rows.map(mapBranch),
        total: Number(rows[0]?.total_count ?? 0),
        page: query.page,
        pageSize: query.pageSize,
      };
    });
  }

  async createBranch(
    principal: AuthenticatedPrincipal,
    input: CreateBranchInput,
  ): Promise<BranchSummaryItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      await this.scope.assertCompanyPermission(
        db,
        auth,
        input.companyId,
        'branch',
        null,
        'branch:create',
        'organisation:manage',
      );

      const company = await dbGetCompany(db, auth.tenantId, input.companyId);
      if (!company) {
        throw new BadRequestException({
          code: 'INVALID_REFERENCE',
          message: 'Company does not exist in this tenant.',
        });
      }

      try {
        const [created] = await db
          .insert(branches)
          .values({
            tenantId: auth.tenantId,
            companyId: input.companyId,
            name: input.name,
            code: input.code,
            branchType: input.branchType,
            timezone: input.timezone,
            addressMetadata: input.addressMetadata ?? {},
            status: 'active',
          })
          .returning();

        await dbRecordTenantAuditEvent(db, {
          tenantId: auth.tenantId,
          actorUserId: auth.actorUserId,
          eventType: 'branch.created',
          targetEntityType: 'branch',
          targetEntityId: created!.id,
          outcome: 'success',
          correlationId: auth.correlationId,
          metadata: { company_id: input.companyId, code: created!.code },
          afterState: {
            name: created!.name,
            code: created!.code,
            branchType: created!.branchType,
          },
        });

        const rows = await dbListBranches(db, {
          tenantId: auth.tenantId,
          allowedCompanyIds: null,
          companyId: input.companyId,
          limit: 100,
          offset: 0,
        });
        return mapBranch(rows.find((b) => b.id === created!.id)!);
      } catch (err) {
        translateTenantDbError(err, 'Unable to create branch.');
      }
    });
  }

  async updateBranch(
    principal: AuthenticatedPrincipal,
    branchId: string,
    input: UpdateBranchInput,
  ): Promise<BranchSummaryItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const [existing] = await db
        .select()
        .from(branches)
        .where(and(eq(branches.tenantId, auth.tenantId), eq(branches.id, branchId)))
        .limit(1);
      if (!existing) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Branch not found.' });
      }
      await this.scope.assertCompanyPermission(
        db,
        auth,
        existing.companyId,
        'branch',
        branchId,
        'branch:update',
        'organisation:manage',
      );
      if (existing.status === 'archived') {
        throw new ConflictException({
          code: 'INVALID_LIFECYCLE',
          message: 'Archived branches cannot be edited.',
        });
      }

      try {
        const patch: Record<string, unknown> = { updatedAt: new Date() };
        if (input.name !== undefined) patch.name = input.name;
        if (input.code !== undefined) patch.code = input.code;
        if (input.branchType !== undefined) patch.branchType = input.branchType;
        if (input.timezone !== undefined) patch.timezone = input.timezone;
        if (input.addressMetadata !== undefined) patch.addressMetadata = input.addressMetadata;

        await db
          .update(branches)
          .set(patch)
          .where(and(eq(branches.tenantId, auth.tenantId), eq(branches.id, branchId)));

        await dbRecordTenantAuditEvent(db, {
          tenantId: auth.tenantId,
          actorUserId: auth.actorUserId,
          eventType: 'branch.updated',
          targetEntityType: 'branch',
          targetEntityId: branchId,
          outcome: 'success',
          correlationId: auth.correlationId,
          metadata: { company_id: existing.companyId },
          beforeState: { name: existing.name, code: existing.code },
          afterState: { ...input },
        });

        const rows = await dbListBranches(db, {
          tenantId: auth.tenantId,
          allowedCompanyIds: null,
          companyId: existing.companyId,
          limit: 100,
          offset: 0,
        });
        return mapBranch(rows.find((b) => b.id === branchId)!);
      } catch (err) {
        translateTenantDbError(err, 'Unable to update branch.');
      }
    });
  }

  async transitionBranchStatus(
    principal: AuthenticatedPrincipal,
    branchId: string,
    targetStatus: 'suspended' | 'active' | 'archived',
    reason: string,
  ): Promise<BranchSummaryItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const [existing] = await db
        .select()
        .from(branches)
        .where(and(eq(branches.tenantId, auth.tenantId), eq(branches.id, branchId)))
        .limit(1);
      if (!existing) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Branch not found.' });
      }
      await this.scope.assertCompanyPermission(
        db,
        auth,
        existing.companyId,
        'branch',
        branchId,
        'branch:manage_lifecycle',
        'organisation:manage',
      );
      if (existing.status === 'archived') {
        throw new ConflictException({
          code: 'INVALID_LIFECYCLE',
          message: 'Archived branches cannot transition status.',
        });
      }

      await db
        .update(branches)
        .set({ status: targetStatus, updatedAt: new Date() })
        .where(and(eq(branches.tenantId, auth.tenantId), eq(branches.id, branchId)));

      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType:
          targetStatus === 'suspended'
            ? 'branch.suspended'
            : targetStatus === 'active'
              ? 'branch.reactivated'
              : 'branch.archived',
        targetEntityType: 'branch',
        targetEntityId: branchId,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: { company_id: existing.companyId, reason },
        beforeState: { status: existing.status },
        afterState: { status: targetStatus },
      });

      const rows = await dbListBranches(db, {
        tenantId: auth.tenantId,
        allowedCompanyIds: null,
        companyId: existing.companyId,
        limit: 100,
        offset: 0,
      });
      return mapBranch(rows.find((b) => b.id === branchId)!);
    });
  }
}
