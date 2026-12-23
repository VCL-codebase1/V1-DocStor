import {
  HttpCode,
  HttpStatus,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import {
  invitationEmailLookupSchema,
  invitationListQuerySchema,
  lifecycleReasonSchema,
} from '@v1-docstor/contracts';
import {
  CurrentPrincipal,
  RequireMfa,
  RequirePlatformAdmin,
  RequirePlatformPermissions,
} from '../auth/auth.decorators.js';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import { parsePlatformInput } from './platform-validation.js';
import { PlatformService } from './platform.service.js';

@ApiTags('Platform Invitations')
@ApiBearerAuth()
@RequireMfa()
@RequirePlatformAdmin('platform_super_admin')
@Controller('platform/invitations')
export class PlatformInvitationsController {
  constructor(
    @Inject(PlatformService)
    private readonly platformService: PlatformService,
  ) {}

  @Post('check-email')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformPermissions('platform:admin_invite')
  @ApiOperation({
    summary: 'Check email availability before inviting a platform or tenant administrator',
  })
  checkPlatformInvitationEmail(@Body() rawBody: unknown) {
    const input = parsePlatformInput(invitationEmailLookupSchema, rawBody, 'invitation email');
    return this.platformService.checkPlatformInvitationEmail(input.email);
  }

  @Get()
  @RequirePlatformPermissions('platform:invitation_read')
  @ApiOperation({
    summary:
      'List platform and tenant-admin onboarding invitations with separated delivery and acceptance status',
  })
  @ApiOkResponse({ description: 'Paginated invitation inventory.' })
  async listInvitations(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() rawQuery: Record<string, unknown>,
  ) {
    const query = parsePlatformInput(invitationListQuerySchema, rawQuery, 'invitation list query');
    return this.platformService.listInvitations(principal, query);
  }

  @Post(':id/resend')
  @RequirePlatformPermissions('platform:invitation_resend')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({ summary: 'Rotate token hash, extend expiry, and resend invitation email' })
  async resendInvitation(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) invitationId: string,
  ) {
    return this.platformService.resendInvitation(principal, invitationId);
  }

  @Post(':id/revoke')
  @RequirePlatformPermissions('platform:invitation_revoke')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({ summary: 'Revoke a pending platform or tenant administrator invitation' })
  async revokeInvitation(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) invitationId: string,
    @Body() rawBody: unknown,
  ) {
    const { reason } = parsePlatformInput(lifecycleReasonSchema, rawBody, 'revocation reason');
    return this.platformService.revokeInvitation(principal, invitationId, reason);
  }
}
