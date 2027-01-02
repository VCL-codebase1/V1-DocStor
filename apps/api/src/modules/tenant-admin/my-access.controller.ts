import { Controller, Get, Header, Inject } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { MyAccess } from '@v1-docstor/contracts';
import { CurrentPrincipal } from '../auth/auth.decorators.js';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import { TenantScopeService } from './tenant-scope.service.js';
import { readMyAccess } from './my-access.query.js';

@ApiTags('Identity & Context')
@ApiBearerAuth()
@Controller('tenant')
export class MyAccessController {
  constructor(@Inject(TenantScopeService) private readonly scope: TenantScopeService) {}
  @Get('my-access')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'View your own roles, memberships, approval authority and clearance' })
  getMyAccess(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<MyAccess> {
    return this.scope.runInTenant(principal, readMyAccess);
  }
}
