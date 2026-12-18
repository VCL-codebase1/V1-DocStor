import { Module } from '@nestjs/common';
import { EmailModule } from '../email/email.module.js';
import { PlatformAdministratorsController } from './platform-administrators.controller.js';
import { PlatformAuditController } from './platform-audit.controller.js';
import { PlatformInvitationsController } from './platform-invitations.controller.js';
import { PlatformOverviewController } from './platform-overview.controller.js';
import { PlatformSettingsController } from './platform-settings.controller.js';
import { PlatformTenantsController } from './platform-tenants.controller.js';
import { PLATFORM_STORE_PORT, PlatformService } from './platform.service.js';
import { SUPABASE_ADMIN_PORT, SupabaseAdminService } from './supabase-admin.service.js';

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
  providers: [
    { provide: SUPABASE_ADMIN_PORT, useValue: undefined },
    { provide: PLATFORM_STORE_PORT, useValue: undefined },
    SupabaseAdminService,
    PlatformService,
  ],
  exports: [SupabaseAdminService, PlatformService],
})
export class PlatformModule {}
