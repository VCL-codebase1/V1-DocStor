import { Controller, Get, Inject } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { LivePlatformOverview } from '@v1-docstor/contracts';
import {
  CurrentPrincipal,
  RequireMfa,
  RequirePlatformAdmin,
  RequirePlatformPermissions,
} from '../auth/auth.decorators.js';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import { PlatformService } from './platform.service.js';

@ApiTags('Platform Overview')
@ApiBearerAuth()
@Controller('platform')
export class PlatformOverviewController {
  constructor(
    @Inject(PlatformService)
    private readonly platformService: PlatformService,
  ) {}

  @Get('overview')
  @RequireMfa()
  @RequirePlatformAdmin('platform_super_admin')
  @RequirePlatformPermissions('platform:overview_read')
  @ApiOperation({
    summary: 'Retrieve database-driven Platform Operations Console overview metrics',
  })
  @ApiOkResponse({
    description: 'Platform tenant, administrator, storage, and service health telemetry.',
  })
  @ApiUnauthorizedResponse({ description: 'Missing, expired, or idle-expired bearer session.' })
  @ApiForbiddenResponse({
    description: 'Requires active platform_super_admin with AAL2 verification.',
  })
  async getOverview(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
  ): Promise<LivePlatformOverview> {
    return this.platformService.getOverview(principal);
  }
}
