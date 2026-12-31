import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import {
  createLegalHoldSchema,
  createRetentionPolicySchema,
  disposalActionSchema,
  recordsListQuerySchema,
  releaseLegalHoldSchema,
  updateRetentionPolicySchema,
} from '@v1-docstor/contracts';
import { CurrentPrincipal, RequireStepUp } from '../../auth/auth.decorators.js';
import type { AuthenticatedPrincipal } from '../../auth/auth.types.js';
import { RecordsService } from './records.service.js';

@ApiTags('Records & Archives Governance')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing, invalid, or expired bearer session.' })
@Controller('records')
export class RecordsController {
  constructor(@Inject(RecordsService) private readonly records: RecordsService) {}

  @Get()
  @ApiOperation({ summary: 'List records, retention status, legal holds and disposition queue' })
  listRecordsOverview(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() rawQuery: Record<string, unknown>,
  ) {
    const parsed = recordsListQuerySchema.safeParse(rawQuery);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid records query.',
      });
    }
    return this.records.getOverview(principal, parsed.data);
  }

  @Get('policies')
  @ApiOperation({ summary: 'List retention policies' })
  listRetentionPolicies(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.records.listRetentionPolicies(principal);
  }

  @Post('policies')
  @ApiOperation({ summary: 'Create a retention policy' })
  createRetentionPolicy(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() rawBody: unknown,
  ) {
    const parsed = createRetentionPolicySchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid retention policy payload.',
      });
    }
    return this.records.createRetentionPolicy(principal, parsed.data);
  }

  @Patch('policies/:policyId')
  @ApiOperation({ summary: 'Update a retention policy' })
  updateRetentionPolicy(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('policyId', new ParseUUIDPipe()) policyId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = updateRetentionPolicySchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid retention policy update.',
      });
    }
    return this.records.updateRetentionPolicy(principal, policyId, parsed.data);
  }

  @Post('policies/:policyId/archive')
  @ApiOperation({ summary: 'Archive a retention policy' })
  archiveRetentionPolicy(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('policyId', new ParseUUIDPipe()) policyId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = disposalActionSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Provide a reason for archiving this policy.',
      });
    }
    return this.records.archiveRetentionPolicy(principal, policyId, parsed.data.reason);
  }

  @Get('legal-holds')
  @ApiOperation({ summary: 'List active and released legal holds' })
  listLegalHolds(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.records.listLegalHolds(principal);
  }

  @Post('legal-holds')
  @RequireStepUp()
  @ApiOperation({ summary: 'Apply a legal hold (requires fresh MFA step-up)' })
  createLegalHold(@CurrentPrincipal() principal: AuthenticatedPrincipal, @Body() rawBody: unknown) {
    const parsed = createLegalHoldSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid legal hold payload.',
      });
    }
    return this.records.createLegalHold(principal, parsed.data);
  }

  @Post('legal-holds/:holdId/release')
  @RequireStepUp()
  @ApiOperation({ summary: 'Release an active legal hold (requires fresh MFA step-up)' })
  releaseLegalHold(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('holdId', new ParseUUIDPipe()) holdId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = releaseLegalHoldSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid release reason.',
      });
    }
    return this.records.releaseLegalHold(principal, holdId, parsed.data.releaseReason);
  }

  @Post('documents/:documentId/queue-disposal')
  @ApiOperation({ summary: 'Queue an archived or expired document for controlled disposal' })
  queueDocumentDisposal(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = disposalActionSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid disposal queue payload.',
      });
    }
    return this.records.queueForDisposal(principal, documentId, parsed.data);
  }

  @Post('documents/:documentId/cancel-disposal')
  @ApiOperation({ summary: 'Cancel queued disposal and return record to archive' })
  cancelDocumentDisposal(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = disposalActionSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid cancel disposal payload.',
      });
    }
    return this.records.cancelDisposal(principal, documentId, parsed.data);
  }

  @Post('documents/:documentId/dispose')
  @RequireStepUp()
  @ApiOperation({
    summary:
      'Execute final disposal, remove stored files and issue immutable Certificate of Destruction (requires fresh MFA)',
  })
  executeDocumentDisposal(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = disposalActionSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid disposal execution payload.',
      });
    }
    return this.records.executeDisposal(principal, documentId, parsed.data);
  }

  @Get('certificates')
  @ApiOperation({ summary: 'List immutable Certificates of Destruction' })
  listDisposalCertificates(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.records.listDisposalCertificates(principal);
  }
}
