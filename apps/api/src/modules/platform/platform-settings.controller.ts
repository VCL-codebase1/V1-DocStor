import { Body, Controller, Get, Inject, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { updatePlatformSettingsSchema } from '@v1-docstor/contracts';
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

@ApiTags('Platform Settings')
@ApiBearerAuth()
@RequireMfa()
@RequirePlatformAdmin('platform_super_admin')
@Controller('platform/settings')
export class PlatformSettingsController {
  constructor(
    @Inject(PlatformService)
    private readonly platformService: PlatformService,
  ) {}

  @Get()
  @RequirePlatformPermissions('platform:settings_read')
  @ApiOperation({
    summary: 'Read global tenant defaults, privileged session policies, and sender posture',
  })
  @ApiOkResponse({ description: 'Global platform settings and non-secret email posture.' })
  async getSettings(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.platformService.getSettings(principal);
  }

  @Patch()
  @RequireStepUp()
  @RequirePlatformPermissions('platform:settings_update')
  @ApiOperation({
    summary:
      'Update global tenant quota/expiry defaults and privileged session controls (requires step-up)',
  })
  async updateSettings(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() rawBody: unknown,
  ) {
    const input = parsePlatformInput(
      updatePlatformSettingsSchema,
      rawBody,
      'platform settings update',
    );
    return this.platformService.updateSettings(principal, input);
  }
}
