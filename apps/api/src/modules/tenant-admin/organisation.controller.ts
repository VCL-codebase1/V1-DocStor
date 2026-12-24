import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  branchListQuerySchema,
  companyListQuerySchema,
  createBranchSchema,
  createCompanySchema,
  createDepartmentSchema,
  departmentListQuerySchema,
  tenantLifecycleReasonSchema,
  updateBranchSchema,
  updateCompanySchema,
  updateDepartmentSchema,
} from '@v1-docstor/contracts';
import { CurrentPrincipal, RequireStepUp } from '../auth/auth.decorators.js';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import { OrganisationService } from './organisation.service.js';

@ApiTags('Tenant Organisation')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing, invalid, or expired bearer session.' })
@ApiForbiddenResponse({ description: 'Insufficient permission, scope, or MFA assurance.' })
@Controller()
export class OrganisationController {
  constructor(
    @Inject(OrganisationService)
    private readonly service: OrganisationService,
  ) {}

  // --- Companies ---

  @Get('companies')
  @ApiOperation({ summary: 'List authorised companies within the active tenant' })
  listCompanies(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() rawQuery: Record<string, unknown>,
  ) {
    const parsed = companyListQuerySchema.safeParse(rawQuery);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid company query.',
      });
    }
    return this.service.listCompanies(principal, parsed.data);
  }

  @Get('companies/:companyId')
  @ApiOperation({ summary: 'Get details for an authorised company' })
  getCompany(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('companyId', new ParseUUIDPipe()) companyId: string,
  ) {
    return this.service.getCompany(principal, companyId);
  }

  @Post('companies')
  @RequireStepUp()
  @ApiOperation({ summary: 'Create a new company or subsidiary (requires fresh AAL2 step-up)' })
  createCompany(@CurrentPrincipal() principal: AuthenticatedPrincipal, @Body() rawBody: unknown) {
    const parsed = createCompanySchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid company payload.',
      });
    }
    return this.service.createCompany(principal, parsed.data);
  }

  @Patch('companies/:companyId')
  @RequireStepUp()
  @ApiOperation({ summary: 'Update company metadata or parent company (cycle-checked)' })
  updateCompany(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('companyId', new ParseUUIDPipe()) companyId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = updateCompanySchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid company update payload.',
      });
    }
    return this.service.updateCompany(principal, companyId, parsed.data);
  }

  @Post('companies/:companyId/suspend')
  @RequireStepUp()
  @ApiOperation({ summary: 'Suspend a company (requires fresh AAL2 step-up)' })
  suspendCompany(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('companyId', new ParseUUIDPipe()) companyId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = tenantLifecycleReasonSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Reason is required.',
      });
    }
    return this.service.transitionCompanyStatus(
      principal,
      companyId,
      'suspended',
      parsed.data.reason,
    );
  }

  @Post('companies/:companyId/reactivate')
  @RequireStepUp()
  @ApiOperation({ summary: 'Reactivate a suspended company' })
  reactivateCompany(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('companyId', new ParseUUIDPipe()) companyId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = tenantLifecycleReasonSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Reason is required.',
      });
    }
    return this.service.transitionCompanyStatus(principal, companyId, 'active', parsed.data.reason);
  }

  @Post('companies/:companyId/archive')
  @RequireStepUp()
  @ApiOperation({ summary: 'Archive a company without deleting historical records' })
  archiveCompany(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('companyId', new ParseUUIDPipe()) companyId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = tenantLifecycleReasonSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Reason is required.',
      });
    }
    return this.service.transitionCompanyStatus(
      principal,
      companyId,
      'archived',
      parsed.data.reason,
    );
  }

  // --- Departments ---

  @Get('departments')
  @ApiOperation({ summary: 'List authorised group and company departments' })
  listDepartments(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() rawQuery: Record<string, unknown>,
  ) {
    const parsed = departmentListQuerySchema.safeParse(rawQuery);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid department query.',
      });
    }
    return this.service.listDepartments(principal, parsed.data);
  }

  @Get('departments/:departmentId')
  @ApiOperation({ summary: 'Get details for an authorised department' })
  getDepartment(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('departmentId', new ParseUUIDPipe()) departmentId: string,
  ) {
    return this.service.getDepartment(principal, departmentId);
  }

  @Post('departments')
  @ApiOperation({
    summary:
      'Create a company department or group department with all or selected company coverage',
  })
  createDepartment(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() rawBody: unknown,
  ) {
    const parsed = createDepartmentSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid department payload.',
      });
    }
    return this.service.createDepartment(principal, parsed.data);
  }

  @Patch('departments/:departmentId')
  @ApiOperation({
    summary: 'Update department details, group coverage or parent within the same scope',
  })
  updateDepartment(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('departmentId', new ParseUUIDPipe()) departmentId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = updateDepartmentSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid department update payload.',
      });
    }
    return this.service.updateDepartment(principal, departmentId, parsed.data);
  }

  @Post('departments/:departmentId/suspend')
  @RequireStepUp()
  @ApiOperation({ summary: 'Suspend a department' })
  suspendDepartment(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('departmentId', new ParseUUIDPipe()) departmentId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = tenantLifecycleReasonSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'Reason is required.' });
    }
    return this.service.transitionDepartmentStatus(
      principal,
      departmentId,
      'suspended',
      parsed.data.reason,
    );
  }

  @Post('departments/:departmentId/reactivate')
  @RequireStepUp()
  @ApiOperation({ summary: 'Reactivate a suspended department' })
  reactivateDepartment(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('departmentId', new ParseUUIDPipe()) departmentId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = tenantLifecycleReasonSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'Reason is required.' });
    }
    return this.service.transitionDepartmentStatus(
      principal,
      departmentId,
      'active',
      parsed.data.reason,
    );
  }

  @Post('departments/:departmentId/archive')
  @RequireStepUp()
  @ApiOperation({ summary: 'Archive a department without deleting historical records' })
  archiveDepartment(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('departmentId', new ParseUUIDPipe()) departmentId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = tenantLifecycleReasonSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'Reason is required.' });
    }
    return this.service.transitionDepartmentStatus(
      principal,
      departmentId,
      'archived',
      parsed.data.reason,
    );
  }

  // --- Branches ---

  @Get('branches')
  @ApiOperation({ summary: 'List authorised company-scoped branches' })
  listBranches(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() rawQuery: Record<string, unknown>,
  ) {
    const parsed = branchListQuerySchema.safeParse(rawQuery);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid branch query.',
      });
    }
    return this.service.listBranches(principal, parsed.data);
  }

  @Post('branches')
  @ApiOperation({ summary: 'Create an operational branch inside an authorised company' })
  createBranch(@CurrentPrincipal() principal: AuthenticatedPrincipal, @Body() rawBody: unknown) {
    const parsed = createBranchSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid branch payload.',
      });
    }
    return this.service.createBranch(principal, parsed.data);
  }

  @Patch('branches/:branchId')
  @ApiOperation({ summary: 'Update operational branch metadata' })
  updateBranch(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = updateBranchSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid branch update payload.',
      });
    }
    return this.service.updateBranch(principal, branchId, parsed.data);
  }

  @Post('branches/:branchId/suspend')
  @RequireStepUp()
  @ApiOperation({ summary: 'Suspend a branch' })
  suspendBranch(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = tenantLifecycleReasonSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'Reason is required.' });
    }
    return this.service.transitionBranchStatus(
      principal,
      branchId,
      'suspended',
      parsed.data.reason,
    );
  }

  @Post('branches/:branchId/reactivate')
  @RequireStepUp()
  @ApiOperation({ summary: 'Reactivate a suspended branch' })
  reactivateBranch(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = tenantLifecycleReasonSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'Reason is required.' });
    }
    return this.service.transitionBranchStatus(principal, branchId, 'active', parsed.data.reason);
  }

  @Post('branches/:branchId/archive')
  @RequireStepUp()
  @ApiOperation({ summary: 'Archive a branch without deleting historical records' })
  archiveBranch(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = tenantLifecycleReasonSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'Reason is required.' });
    }
    return this.service.transitionBranchStatus(principal, branchId, 'archived', parsed.data.reason);
  }
}
