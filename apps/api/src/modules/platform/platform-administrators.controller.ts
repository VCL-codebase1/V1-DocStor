import { Body, Controller, Get, Inject, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import {
  adminListQuerySchema,
  invitePlatformAdminSchema,
  lifecycleReasonSchema,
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

@ApiTags('Platform Administrators')
@ApiBearerAuth()
@RequireMfa()
@RequirePlatformAdmin('platform_super_admin')
@Controller('platform/administrators')
export class PlatformAdministratorsController {
  constructor(
    @Inject(PlatformService)
    private readonly platformService: PlatformService,
  ) {}

  @Get()
  @RequirePlatformPermissions('platform:admin_read')
  @ApiOperation({ summary: 'List Platform Administrator role assignments and verification status' })
  @ApiOkResponse({ description: 'Paginated list of Platform Administrators.' })
  async listAdministrators(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() rawQuery: Record<string, unknown>,
  ) {
    const query = parsePlatformInput(adminListQuerySchema, rawQuery, 'administrator list query');
    return this.platformService.listAdministrators(principal, query);
  }

  @Get(':assignmentId')
  @RequirePlatformPermissions('platform:admin_read')
  @ApiParam({ name: 'assignmentId', format: 'uuid' })
  @ApiOperation({ summary: 'Get detailed Platform Administrator assignment record' })
  async getAdministrator(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('assignmentId', new ParseUUIDPipe()) assignmentId: string,
  ) {
    return this.platformService.getAdministrator(principal, assignmentId);
  }

  @Post('invite')
  @RequireStepUp()
  @RequirePlatformPermissions('platform:admin_invite')
  @ApiOperation({
    summary:
      'Invite an additional Platform Super Administrator via branded Resend email (requires fresh step-up)',
  })
  @ApiCreatedResponse({ description: 'Platform invitation recorded and delivery attempted.' })
  async inviteAdministrator(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() rawBody: unknown,
  ) {
    const input = parsePlatformInput(
      invitePlatformAdminSchema,
      rawBody,
      'platform administrator invitation payload',
    );
    return this.platformService.invitePlatformAdmin(principal, input);
  }

  @Post(':assignmentId/suspend')
  @RequireStepUp()
  @RequirePlatformPermissions('platform:admin_suspend')
  @ApiParam({ name: 'assignmentId', format: 'uuid' })
  @ApiOperation({ summary: 'Suspend a Platform Administrator assignment (requires fresh step-up)' })
  @ApiConflictResponse({
    description: 'Cannot suspend the last active Platform Super Administrator.',
  })
  async suspendAdministrator(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('assignmentId', new ParseUUIDPipe()) assignmentId: string,
    @Body() rawBody: unknown,
  ) {
    const { reason } = parsePlatformInput(lifecycleReasonSchema, rawBody, 'suspension reason');
    return this.platformService.transitionAdminAssignment(
      principal,
      assignmentId,
      'suspend',
      reason,
    );
  }

  @Post(':assignmentId/reactivate')
  @RequireStepUp()
  @RequirePlatformPermissions('platform:admin_reactivate')
  @ApiParam({ name: 'assignmentId', format: 'uuid' })
  @ApiOperation({ summary: 'Reactivate a suspended Platform Administrator assignment' })
  async reactivateAdministrator(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('assignmentId', new ParseUUIDPipe()) assignmentId: string,
    @Body() rawBody: unknown,
  ) {
    const { reason } = parsePlatformInput(lifecycleReasonSchema, rawBody, 'reactivation reason');
    return this.platformService.transitionAdminAssignment(
      principal,
      assignmentId,
      'reactivate',
      reason,
    );
  }

  @Post(':assignmentId/revoke')
  @RequireStepUp()
  @RequirePlatformPermissions('platform:admin_revoke')
  @ApiParam({ name: 'assignmentId', format: 'uuid' })
  @ApiOperation({ summary: 'Permanently revoke a Platform Administrator assignment' })
  @ApiConflictResponse({
    description: 'Cannot revoke the last active Platform Super Administrator.',
  })
  async revokeAdministrator(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('assignmentId', new ParseUUIDPipe()) assignmentId: string,
    @Body() rawBody: unknown,
  ) {
    const { reason } = parsePlatformInput(lifecycleReasonSchema, rawBody, 'revocation reason');
    return this.platformService.transitionAdminAssignment(
      principal,
      assignmentId,
      'revoke',
      reason,
    );
  }
}
