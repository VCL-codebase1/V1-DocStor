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
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  createDocumentCategorySchema,
  docReasonSchema,
  updateDocumentCategorySchema,
  updateDocumentNumberingSchema,
} from '@v1-docstor/contracts';
import { CurrentPrincipal, RequireStepUp } from '../auth/auth.decorators.js';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import { DocumentConfigService } from './document-config.service.js';

@ApiTags('Document Configuration')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing, invalid, or expired bearer session.' })
@ApiForbiddenResponse({ description: 'Insufficient permission or MFA.' })
@Controller()
export class DocumentConfigController {
  constructor(
    @Inject(DocumentConfigService)
    private readonly service: DocumentConfigService,
  ) {}

  @Get('document-categories')
  @ApiOperation({ summary: 'List tenant-configured document categories' })
  listCategories(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query('includeArchived') includeArchived?: string,
  ) {
    return this.service.listCategories(principal, includeArchived !== 'false');
  }

  @Post('document-categories')
  @RequireStepUp()
  @ApiOperation({ summary: 'Create a configurable document category' })
  createCategory(@CurrentPrincipal() principal: AuthenticatedPrincipal, @Body() rawBody: unknown) {
    const parsed = createDocumentCategorySchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid document category payload.',
      });
    }
    return this.service.createCategory(principal, parsed.data);
  }

  @Patch('document-categories/:categoryId')
  @RequireStepUp()
  @ApiOperation({ summary: 'Update a configurable document category' })
  updateCategory(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('categoryId', new ParseUUIDPipe()) categoryId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = updateDocumentCategorySchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid category update payload.',
      });
    }
    return this.service.updateCategory(principal, categoryId, parsed.data);
  }

  @Post('document-categories/:categoryId/archive')
  @RequireStepUp()
  @ApiOperation({ summary: 'Archive a document category without modifying existing references' })
  archiveCategory(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('categoryId', new ParseUUIDPipe()) categoryId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = docReasonSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Archive reason is required.',
      });
    }
    return this.service.archiveCategory(principal, categoryId, parsed.data.reason);
  }

  @Get('document-classifications')
  @ApiOperation({ summary: 'List the 5 ordered confidentiality classifications' })
  listClassifications(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.service.listClassifications(principal);
  }

  @Get('document-numbering')
  @ApiOperation({ summary: 'Get tenant document reference numbering configuration' })
  getNumbering(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.service.getNumberingConfig(principal);
  }

  @Patch('document-numbering')
  @RequireStepUp()
  @ApiOperation({ summary: 'Update document numbering pattern (never renumbers existing docs)' })
  updateNumbering(@CurrentPrincipal() principal: AuthenticatedPrincipal, @Body() rawBody: unknown) {
    const parsed = updateDocumentNumberingSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid numbering configuration.',
      });
    }
    return this.service.updateNumberingConfig(principal, parsed.data);
  }
}
