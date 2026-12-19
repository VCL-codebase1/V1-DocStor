import { Module } from '@nestjs/common';
import { EmailModule } from '../email/email.module.js';
import { PlatformAdministratorsController } from './platform-administrators.controller.js';
import { PlatformAuditController } from './platform-audit.controller.js';
import { PlatformInvitationsController } from './platform-invitations.controller.js';
import { PlatformOverviewController } from './platform-overview.controller.js';
import { PlatformSettingsController } from './platform-settings.controller.js';
import { PlatformTenantsController } from './platform-tenants.controller.js';
import { PLATFORM_STORE_PORT, PlatformService } from './platform.service.js';

@Module({
  imports: [EmailModule],
  controllers: [
    PlatformOverviewController,
    PlatformTenantsController,
    PlatformAdministratorsController,
    PlatformInvitationsController,
    PlatformAuditController,
    PlatformSettingsController,
  ],
  providers: [{ provide: PLATFORM_STORE_PORT, useValue: undefined }, PlatformService],
  exports: [PlatformService],
})
export class PlatformModule {}
