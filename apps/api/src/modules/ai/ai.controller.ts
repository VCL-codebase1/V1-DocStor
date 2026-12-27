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
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import {
  askDocstorSchema,
  documentAiRequestSchema,
  documentDiffRequestSchema,
  reindexAiSchema,
  updateTenantAiSettingsSchema,
} from '@v1-docstor/contracts';
import { CurrentPrincipal, RequireStepUp } from '../auth/auth.decorators.js';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import { AiService } from './ai.service.js';

@ApiTags('AI Governance & Assistant')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing, invalid, or expired bearer session.' })
@Controller('ai')
export class AiController {
  constructor(@Inject(AiService) private readonly ai: AiService) {}

  @Get('settings')
  @ApiOperation({ summary: 'Get tenant AI governance settings and provider readiness' })
  getAiSettings(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.ai.getSettings(principal);
  }

  @Patch('settings')
  @RequireStepUp()
  @ApiOperation({ summary: 'Update tenant AI governance settings (requires fresh MFA)' })
  updateAiSettings(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() rawBody: unknown,
  ) {
    const parsed = updateTenantAiSettingsSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid AI settings payload.',
      });
    }
    return this.ai.updateSettings(principal, parsed.data);
  }

  @Get('usage')
  @ApiOperation({ summary: 'Get tenant AI usage metrics and daily quota consumption' })
  getAiUsage(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.ai.getUsage(principal);
  }

  @Post('reindex')
  @ApiOperation({ summary: 'Enqueue AI text/OCR indexing for existing eligible documents' })
  reindexAiDocuments(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() rawBody: unknown,
  ) {
    const parsed = reindexAiSchema.safeParse(rawBody ?? {});
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid reindex request.',
      });
    }
    return this.ai.reindexDocuments(principal, parsed.data);
  }

  @Post('documents/:documentId/suggest-metadata')
  @ApiOperation({ summary: 'Generate AI metadata suggestions for a clean document' })
  suggestDocumentMetadata(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = documentAiRequestSchema.safeParse(rawBody ?? {});
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid metadata suggestion request.',
      });
    }
    return this.ai.suggestMetadata(principal, documentId, parsed.data);
  }

  @Post('documents/:documentId/summary')
  @ApiOperation({ summary: 'Generate a cached executive summary for a clean document' })
  generateDocumentSummary(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = documentAiRequestSchema.safeParse(rawBody ?? {});
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid summary request.',
      });
    }
    return this.ai.generateSummary(principal, documentId, parsed.data);
  }

  @Post('documents/:documentId/diff')
  @ApiOperation({ summary: 'Compare two revisions of a document using AI' })
  generateDocumentDiff(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = documentDiffRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid revision diff request.',
      });
    }
    return this.ai.generateDiff(principal, documentId, parsed.data);
  }

  @Post('ask')
  @ApiOperation({ summary: 'Ask grounded questions across authorised effective documents' })
  askDocstor(@CurrentPrincipal() principal: AuthenticatedPrincipal, @Body() rawBody: unknown) {
    const parsed = askDocstorSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid Ask Docstor query.',
      });
    }
    return this.ai.askDocstor(principal, parsed.data);
  }
}
