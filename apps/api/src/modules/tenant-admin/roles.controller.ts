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
  assignRoleSchema,
  createRoleSchema,
  duplicateRoleSchema,
  permissionCatalogueQuerySchema,
  roleListQuerySchema,
  tenantLifecycleReasonSchema,
  updateRoleSchema,
} from '@v1-docstor/contracts';
import { CurrentPrincipal, RequireStepUp } from '../auth/auth.decorators.js';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import { RolesService } from './roles.service.js';

@ApiTags('Tenant RBAC & Roles')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing, invalid, or expired bearer session.' })
@ApiForbiddenResponse({ description: 'Insufficient permission, scope, delegation, or MFA.' })
@Controller()
export class RolesController {
  constructor(
    @Inject(RolesService)
    private readonly service: RolesService,
  ) {}

  @Get('permissions')
  @ApiOperation({
    summary: 'Compare held permissions and delegation eligibility',
    description:
      'Defaults to the workspace. Supply either companyId or departmentId for one of your assigned scopes. Only workspace authority permits edits to shared role definitions.',
  })
  listPermissions(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() rawQuery: Record<string, unknown>,
  ) {
    const parsed = permissionCatalogueQuerySchema.safeParse(rawQuery);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid permission scope.',
      });
    }
    return this.service.listPermissions(principal, parsed.data);
  }

  @Get('roles')
  @ApiOperation({ summary: 'List system and custom roles within the active tenant' })
  listRoles(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() rawQuery: Record<string, unknown>,
  ) {
    const parsed = roleListQuerySchema.safeParse(rawQuery);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid role query.',
      });
    }
    return this.service.listRoles(principal, parsed.data);
  }

  @Get('roles/:roleId')
  @ApiOperation({ summary: 'Get role definition and granted permission codes' })
  getRole(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('roleId', new ParseUUIDPipe()) roleId: string,
  ) {
    return this.service.getRole(principal, roleId);
  }

  @Post('roles')
  @RequireStepUp()
  @ApiOperation({ summary: 'Create a custom business role within delegation ceiling' })
  createRole(@CurrentPrincipal() principal: AuthenticatedPrincipal, @Body() rawBody: unknown) {
    const parsed = createRoleSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid role payload.',
      });
    }
    return this.service.createRole(principal, parsed.data);
  }

  @Patch('roles/:roleId')
  @RequireStepUp()
  @ApiOperation({ summary: 'Update a custom role and recalculate effective permissions' })
  updateRole(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('roleId', new ParseUUIDPipe()) roleId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = updateRoleSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid role update payload.',
      });
    }
    return this.service.updateRole(principal, roleId, parsed.data);
  }

  @Post('roles/:roleId/duplicate')
  @RequireStepUp()
  @ApiOperation({ summary: 'Duplicate an authorised role into a new custom role' })
  duplicateRole(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('roleId', new ParseUUIDPipe()) roleId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = duplicateRoleSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid duplicate role payload.',
      });
    }
    return this.service.duplicateRole(principal, roleId, parsed.data);
  }

  @Post('roles/:roleId/archive')
  @RequireStepUp()
  @ApiOperation({ summary: 'Archive a custom role (protects system roles and last admin)' })
  archiveRole(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('roleId', new ParseUUIDPipe()) roleId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = tenantLifecycleReasonSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'Reason is required.' });
    }
    return this.service.archiveRole(principal, roleId, parsed.data.reason);
  }

  @Get('memberships/:membershipId/role-assignments')
  @ApiOperation({ summary: 'List active and historical scoped role assignments for a member' })
  listRoleAssignments(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('membershipId', new ParseUUIDPipe()) membershipId: string,
  ) {
    return this.service.listMembershipRoleAssignments(principal, membershipId);
  }

  @Post('memberships/:membershipId/role-assignments')
  @RequireStepUp()
  @ApiOperation({
    summary: 'Assign a scoped role to a member (enforces delegation ceiling and anti-escalation)',
  })
  assignRole(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('membershipId', new ParseUUIDPipe()) membershipId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = assignRoleSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid role assignment payload.',
      });
    }
    return this.service.assignRole(principal, membershipId, parsed.data);
  }

  @Delete('memberships/:membershipId/role-assignments/:assignmentId')
  @RequireStepUp()
  @ApiOperation({
    summary: 'Revoke a scoped role assignment (preserves history and protects last admin)',
  })
  revokeRoleAssignment(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('membershipId', new ParseUUIDPipe()) membershipId: string,
    @Param('assignmentId', new ParseUUIDPipe()) assignmentId: string,
    @Query('reason') reason?: string,
  ) {
    return this.service.revokeRoleAssignment(
      principal,
      membershipId,
      assignmentId,
      reason?.trim() || 'Revoked by administrator',
    );
  }
}
