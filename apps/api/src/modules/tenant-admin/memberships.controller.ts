import {
  BadRequestException,
  Body,
  Controller,
  Delete,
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
  assignCompanyMembershipSchema,
  assignDepartmentMembershipSchema,
  membershipListQuerySchema,
  tenantLifecycleReasonSchema,
  updateMembershipSchema,
} from '@v1-docstor/contracts';
import { CurrentPrincipal, RequireStepUp } from '../auth/auth.decorators.js';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import { MembershipsService } from './memberships.service.js';

@ApiTags('Tenant Memberships')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing, invalid, or expired bearer session.' })
@ApiForbiddenResponse({ description: 'Insufficient permission, scope, or MFA assurance.' })
@Controller('memberships')
export class MembershipsController {
  constructor(
    @Inject(MembershipsService)
    private readonly service: MembershipsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List authorised tenant memberships with organisational assignments' })
  listMemberships(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() rawQuery: Record<string, unknown>,
  ) {
    const parsed = membershipListQuerySchema.safeParse(rawQuery);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid membership query.',
      });
    }
    return this.service.listMemberships(principal, parsed.data);
  }

  @Get(':membershipId')
  @ApiOperation({ summary: 'Get detailed membership profile, org assignments, and roles' })
  getMembership(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('membershipId', new ParseUUIDPipe()) membershipId: string,
  ) {
    return this.service.getMembership(principal, membershipId);
  }

  @Patch(':membershipId')
  @RequireStepUp()
  @ApiOperation({ summary: 'Update membership type, employee reference, job title, or expiry' })
  updateMembership(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('membershipId', new ParseUUIDPipe()) membershipId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = updateMembershipSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid membership update payload.',
      });
    }
    return this.service.updateMembership(principal, membershipId, parsed.data);
  }

  @Post(':membershipId/suspend')
  @RequireStepUp()
  @ApiOperation({ summary: 'Suspend a tenant membership (protects last Tenant Administrator)' })
  suspendMembership(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('membershipId', new ParseUUIDPipe()) membershipId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = tenantLifecycleReasonSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'Reason is required.' });
    }
    return this.service.transitionMembershipStatus(
      principal,
      membershipId,
      'suspended',
      parsed.data.reason,
    );
  }

  @Post(':membershipId/reactivate')
  @RequireStepUp()
  @ApiOperation({ summary: 'Reactivate a suspended tenant membership' })
  reactivateMembership(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('membershipId', new ParseUUIDPipe()) membershipId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = tenantLifecycleReasonSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'Reason is required.' });
    }
    return this.service.transitionMembershipStatus(
      principal,
      membershipId,
      'active',
      parsed.data.reason,
    );
  }

  @Post(':membershipId/revoke')
  @RequireStepUp()
  @ApiOperation({ summary: 'Revoke a tenant membership (protects last Tenant Administrator)' })
  revokeMembership(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('membershipId', new ParseUUIDPipe()) membershipId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = tenantLifecycleReasonSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'Reason is required.' });
    }
    return this.service.transitionMembershipStatus(
      principal,
      membershipId,
      'revoked',
      parsed.data.reason,
    );
  }

  @Post(':membershipId/companies')
  @RequireStepUp()
  @ApiOperation({ summary: 'Assign a member to an active company inside the tenant' })
  assignCompany(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('membershipId', new ParseUUIDPipe()) membershipId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = assignCompanyMembershipSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid company membership payload.',
      });
    }
    return this.service.assignCompanyMembership(principal, membershipId, parsed.data);
  }

  @Delete(':membershipId/companies/:companyMembershipId')
  @RequireStepUp()
  @ApiOperation({ summary: 'Revoke a member company assignment' })
  revokeCompany(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('membershipId', new ParseUUIDPipe()) membershipId: string,
    @Param('companyMembershipId', new ParseUUIDPipe()) companyMembershipId: string,
  ) {
    return this.service.revokeCompanyMembership(principal, membershipId, companyMembershipId);
  }

  @Post(':membershipId/departments')
  @RequireStepUp()
  @ApiOperation({ summary: 'Assign a member to an active department inside a company' })
  assignDepartment(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('membershipId', new ParseUUIDPipe()) membershipId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = assignDepartmentMembershipSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid department membership payload.',
      });
    }
    return this.service.assignDepartmentMembership(principal, membershipId, parsed.data);
  }

  @Delete(':membershipId/departments/:departmentMembershipId')
  @RequireStepUp()
  @ApiOperation({ summary: 'Revoke a member department assignment' })
  revokeDepartment(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('membershipId', new ParseUUIDPipe()) membershipId: string,
    @Param('departmentMembershipId', new ParseUUIDPipe()) departmentMembershipId: string,
  ) {
    return this.service.revokeDepartmentMembership(principal, membershipId, departmentMembershipId);
  }
}
