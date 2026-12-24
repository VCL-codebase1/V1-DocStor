import {
  HttpCode,
  HttpStatus,
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  createTenantInvitationSchema,
  invitationEmailLookupSchema,
  tenantInvitationListQuerySchema,
  tenantLifecycleReasonSchema,
} from '@v1-docstor/contracts';
import { CurrentPrincipal, RequireStepUp } from '../auth/auth.decorators.js';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import { TenantInvitationsService } from './tenant-invitations.service.js';

@ApiTags('Tenant Invitations')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing, invalid, or expired bearer session.' })
@ApiForbiddenResponse({ description: 'Insufficient permission, scope, delegation, or MFA.' })
@Controller('invitations')
export class TenantInvitationsController {
  constructor(
    @Inject(TenantInvitationsService)
    private readonly service: TenantInvitationsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List tenant employee invitations and Resend delivery statuses' })
  listInvitations(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() rawQuery: Record<string, unknown>,
  ) {
    const parsed = tenantInvitationListQuerySchema.safeParse(rawQuery);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid invitation query.',
      });
    }
    return this.service.listInvitations(principal, parsed.data);
  }

  @Post('check-email')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Check work email availability before inviting an employee' })
  checkTenantInvitationEmail(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() rawBody: unknown,
  ) {
    const parsed = invitationEmailLookupSchema.safeParse(rawBody);
    if (!parsed.success)
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'Enter a valid work email address.',
      });
    return this.service.checkTenantInvitationEmail(principal, parsed.data.email);
  }

  @Post()
  @ApiOperation({
    summary:
      'Create and dispatch a branded employee invitation (requires fresh AAL2 step-up for privileged roles)',
  })
  createInvitation(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() rawBody: unknown,
  ) {
    const parsed = createTenantInvitationSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid invitation payload.',
      });
    }
    return this.service.createInvitation(principal, parsed.data);
  }

  @Post(':invitationId/resend')
  @RequireStepUp()
  @ApiOperation({ summary: 'Rotate token hash and resend a pending tenant invitation' })
  resendInvitation(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('invitationId', new ParseUUIDPipe()) invitationId: string,
  ) {
    return this.service.resendInvitation(principal, invitationId);
  }

  @Post(':invitationId/revoke')
  @RequireStepUp()
  @ApiOperation({ summary: 'Revoke a pending tenant invitation immediately' })
  revokeInvitation(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('invitationId', new ParseUUIDPipe()) invitationId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = tenantLifecycleReasonSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'Reason is required.' });
    }
    return this.service.revokeInvitation(principal, invitationId, parsed.data.reason);
  }
}
