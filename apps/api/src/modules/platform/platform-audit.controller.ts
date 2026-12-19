import { Controller, Get, Inject, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { platformAuditQuerySchema } from '@v1-docstor/contracts';
import {
  CurrentPrincipal,
  RequireMfa,
  RequirePlatformAdmin,
  RequirePlatformPermissions,
} from '../auth/auth.decorators.js';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import { parsePlatformInput } from './platform-validation.js';
import { PlatformService } from './platform.service.js';

@ApiTags('Platform Audit')
@ApiBearerAuth()
@RequireMfa()
@RequirePlatformAdmin('platform_super_admin')
@Controller('platform/audit-events')
export class PlatformAuditController {
  constructor(
    @Inject(PlatformService)
    private readonly platformService: PlatformService,
  ) {}

  @Get()
  @RequirePlatformPermissions('platform:audit_read')
  @ApiOperation({
    summary: 'Inspect platform-scoped security and administrative lifecycle audit events',
  })
  @ApiOkResponse({ description: 'Paginated platform and security audit events.' })
  async listAuditEvents(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() rawQuery: Record<string, unknown>,
  ) {
    const query = parsePlatformInput(platformAuditQuerySchema, rawQuery, 'audit event query');
    return this.platformService.listAuditEvents(principal, query);
  }
}
