import {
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
  createDocumentAccessGrantSchema,
  createMembershipClearanceSchema,
  docReasonSchema,
} from '@v1-docstor/contracts';
import { CurrentPrincipal, RequireStepUp } from '../auth/auth.decorators.js';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import { DocumentAccessAdminService } from './document-access-admin.service.js';

@ApiTags('Document Access Grants & Confidentiality Clearance')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing, invalid, or expired bearer session.' })
@ApiForbiddenResponse({ description: 'Insufficient permission, delegation ceiling, or MFA.' })
@Controller()
export class DocumentAccessController {
  constructor(
    @Inject(DocumentAccessAdminService)
    private readonly service: DocumentAccessAdminService,
  ) {}

  @Get('documents/:documentId/access-grants')
  @ApiOperation({ summary: 'List explicit individual access grants for a document' })
  listGrants(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
  ) {
    return this.service.listDocumentGrants(principal, documentId);
  }

  @Post('documents/:documentId/access-grants')
  @RequireStepUp()
  @ApiOperation({ summary: 'Create an explicit per-document access grant (no self-grant)' })
  createGrant(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = createDocumentAccessGrantSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid access grant payload.',
      });
    }
    return this.service.createDocumentGrant(principal, documentId, parsed.data);
  }

  @Post('documents/:documentId/access-grants/:grantId/revoke')
  @RequireStepUp()
  @ApiOperation({ summary: 'Revoke an explicit per-document access grant' })
  revokeGrant(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
    @Param('grantId', new ParseUUIDPipe()) grantId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = docReasonSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Revocation reason is required.',
      });
    }
    return this.service.revokeDocumentGrant(principal, documentId, grantId, parsed.data.reason);
  }

  @Get('document-clearances')
  @ApiOperation({ summary: 'List scoped membership confidentiality clearances' })
  listClearances(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query('membershipId') membershipId?: string,
  ) {
    return this.service.listClearances(principal, membershipId || undefined);
  }

  @Post('document-clearances')
  @RequireStepUp()
  @ApiOperation({
    summary: 'Grant scoped confidentiality clearance to an eligible membership (no self-elevation)',
  })
  grantClearance(@CurrentPrincipal() principal: AuthenticatedPrincipal, @Body() rawBody: unknown) {
    const parsed = createMembershipClearanceSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid clearance payload.',
      });
    }
    return this.service.grantClearance(principal, parsed.data);
  }

  @Post('document-clearances/:clearanceId/revoke')
  @RequireStepUp()
  @ApiOperation({ summary: 'Revoke an active confidentiality clearance' })
  revokeClearance(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('clearanceId', new ParseUUIDPipe()) clearanceId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = docReasonSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Revocation reason is required.',
      });
    }
    return this.service.revokeClearance(principal, clearanceId, parsed.data.reason);
  }
}
