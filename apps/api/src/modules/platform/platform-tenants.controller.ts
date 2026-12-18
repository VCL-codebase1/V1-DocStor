import {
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
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import {
  createTenantSchema,
  inviteTenantAdminSchema,
  lifecycleReasonSchema,
  tenantListQuerySchema,
  updateTenantSchema,
} from '@v1-docstor/contracts';
import {
  CurrentPrincipal,
  RequireMfa,
  RequirePlatformAdmin,
  RequirePlatformPermissions,
  RequireStepUp,
} from '../auth/auth.decorators.js';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import { parsePlatformInput } from './platform-validation.js';
import { PlatformService } from './platform.service.js';

@ApiTags('Platform Tenants')
@ApiBearerAuth()
@RequireMfa()
@RequirePlatformAdmin('platform_super_admin')
@Controller('platform/tenants')
export class PlatformTenantsController {
  constructor(
    @Inject(PlatformService)
    private readonly platformService: PlatformService,
  ) {}

  @Get()
  @RequirePlatformPermissions('platform:tenant_read')
  @ApiOperation({ summary: 'List provisioned tenants with lifecycle status and quota utilisation' })
  @ApiOkResponse({ description: 'Paginated list of tenants visible to platform operators.' })
  async listTenants(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() rawQuery: Record<string, unknown>,
  ) {
    const query = parsePlatformInput(tenantListQuerySchema, rawQuery, 'tenant list query');
    return this.platformService.listTenants(principal, query);
  }

  @Post()
  @RequirePlatformPermissions('platform:tenant_create')
  @ApiOperation({
    summary:
      'Provision a new isolated tenant with default role templates and optional initial admin invitation',
  })
  @ApiCreatedResponse({ description: 'Tenant provisioned atomically with audit trail.' })
  async createTenant(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() rawBody: unknown,
  ) {
    const input = parsePlatformInput(createTenantSchema, rawBody, 'create tenant payload');
    return this.platformService.createTenant(principal, input);
  }

  @Get(':id')
  @RequirePlatformPermissions('platform:tenant_read')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({ summary: 'Inspect single tenant governance metadata and storage configuration' })
  @ApiOkResponse({ description: 'Tenant detail record without access to tenant documents.' })
  async getTenant(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) tenantId: string,
  ) {
    return this.platformService.getTenant(principal, tenantId);
  }

  @Patch(':id')
  @RequirePlatformPermissions('platform:tenant_update')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({ summary: 'Update tenant metadata, locale, quota, or session defaults' })
  @ApiOkResponse({ description: 'Updated tenant governance record.' })
  async updateTenant(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) tenantId: string,
    @Body() rawBody: unknown,
  ) {
    const input = parsePlatformInput(updateTenantSchema, rawBody, 'tenant update payload');
    return this.platformService.updateTenant(principal, tenantId, input);
  }

  @Post(':id/suspend')
  @RequireStepUp()
  @RequirePlatformPermissions('platform:tenant_suspend')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({ summary: 'Suspend an active tenant (requires fresh MFA step-up)' })
  @ApiForbiddenResponse({ description: 'Requires fresh AAL2 step-up verification.' })
  async suspendTenant(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) tenantId: string,
    @Body() rawBody: unknown,
  ) {
    const { reason } = parsePlatformInput(lifecycleReasonSchema, rawBody, 'suspension reason');
    return this.platformService.transitionTenantStatus(principal, tenantId, 'suspended', reason);
  }

  @Post(':id/reactivate')
  @RequireStepUp()
  @RequirePlatformPermissions('platform:tenant_reactivate')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({ summary: 'Reactivate a suspended tenant (requires fresh MFA step-up)' })
  async reactivateTenant(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) tenantId: string,
    @Body() rawBody: unknown,
  ) {
    const { reason } = parsePlatformInput(lifecycleReasonSchema, rawBody, 'reactivation reason');
    return this.platformService.transitionTenantStatus(principal, tenantId, 'active', reason);
  }

  @Post(':id/archive')
  @RequireStepUp()
  @RequirePlatformPermissions('platform:tenant_archive')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({ summary: 'Archive a tenant lifecycle record (requires fresh MFA step-up)' })
  async archiveTenant(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) tenantId: string,
    @Body() rawBody: unknown,
  ) {
    const { reason } = parsePlatformInput(lifecycleReasonSchema, rawBody, 'archival reason');
    return this.platformService.transitionTenantStatus(principal, tenantId, 'archived', reason);
  }

  @Post(':id/invitations/tenant-admin')
  @RequirePlatformPermissions('platform:tenant_admin_invite')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({ summary: 'Invite an initial or additional Tenant Administrator to a tenant' })
  @ApiCreatedResponse({ description: 'Invitation persisted and Resend delivery attempted.' })
  async inviteTenantAdmin(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) tenantId: string,
    @Body() rawBody: unknown,
  ) {
    const input = parsePlatformInput(
      inviteTenantAdminSchema,
      rawBody,
      'tenant admin invitation payload',
    );
    return this.platformService.inviteTenantAdmin(principal, tenantId, input);
  }
}
