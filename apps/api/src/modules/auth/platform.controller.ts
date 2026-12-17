import { Controller, Get, Inject } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PlatformOverviewResponse } from '@v1-docstor/contracts';
import { AuthAuditService } from './auth-audit.service.js';
import { CurrentPrincipal, RequireMfa, RequirePlatformAdmin } from './auth.decorators.js';
import type { AuthenticatedPrincipal } from './auth.types.js';
import { IdentityResolutionService } from './identity-resolution.service.js';

@ApiTags('Platform Console')
@ApiBearerAuth()
@Controller('platform')
export class PlatformController {
  constructor(
    @Inject(IdentityResolutionService)
    private readonly identityResolution: IdentityResolutionService,
    @Inject(AuthAuditService)
    private readonly authAudit: AuthAuditService,
  ) {}

  @Get('overview')
  @RequireMfa()
  @RequirePlatformAdmin('platform_super_admin')
  @ApiOperation({
    summary:
      'Minimal authenticated Platform Console overview (requires MFA + platform_super_admin)',
  })
  @ApiOkResponse({
    description: 'Verified Platform Console summary without tenant document access.',
  })
  async getOverview(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
  ): Promise<PlatformOverviewResponse> {
    const stats = await this.identityResolution.getPlatformOverviewStats();

    await this.authAudit.recordSecurityEvent({
      actorUserId: principal.identity.userProfileId,
      actorType: 'platform_admin',
      eventType: 'platform.overview.viewed',
      targetEntityType: 'platform_console',
      targetEntityId: 'overview',
      outcome: 'success',
      correlationId: principal.correlationId,
    });

    return {
      status: 'authenticated_platform_console',
      activePlatformRole: 'platform_super_admin',
      inactiveReservedRoles: ['platform_support_admin', 'platform_security_auditor'],
      boundaryStatement:
        'Platform Administration provides tenant lifecycle governance only and grants zero automatic access to tenant documents, customer content, or tenant approvals.',
      bootstrapCompleted: stats.bootstrapCompleted,
      tenantCount: stats.tenantCount,
    };
  }
}
