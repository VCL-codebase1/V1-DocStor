import { Module } from '@nestjs/common';
import { EmailModule } from '../email/email.module.js';
import { MyAccessController } from './my-access.controller.js';
import { MembershipsController } from './memberships.controller.js';
import { MembershipsService } from './memberships.service.js';
import { OrganisationController } from './organisation.controller.js';
import { OrganisationService } from './organisation.service.js';
import { RolesController } from './roles.controller.js';
import { RolesService } from './roles.service.js';
import { TenantAdminController } from './tenant-admin.controller.js';
import { TenantAdminService } from './tenant-admin.service.js';
import { TenantInvitationsController } from './tenant-invitations.controller.js';
import { TenantInvitationsService } from './tenant-invitations.service.js';
import { TenantScopeService } from './tenant-scope.service.js';

@Module({
  imports: [EmailModule],
  controllers: [
    MyAccessController,
    TenantAdminController,
    OrganisationController,
    MembershipsController,
    RolesController,
    TenantInvitationsController,
  ],
  providers: [
    TenantScopeService,
    TenantAdminService,
    OrganisationService,
    MembershipsService,
    RolesService,
    TenantInvitationsService,
  ],
  exports: [TenantScopeService],
})
export class TenantAdminModule {}
