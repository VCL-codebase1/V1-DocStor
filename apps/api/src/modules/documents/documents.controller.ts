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
  createDocumentVersionSchema,
  docReasonSchema,
  documentListQuerySchema,
  registerDocumentSchema,
  updateDocumentSchema,
  moveDocumentsSchema,
  shareDocumentsSchema,
  archiveDocumentsSchema,
} from '@v1-docstor/contracts';
import { memberLookupQuerySchema, favouriteSchema } from '../../common/request-schemas.js';
import { CurrentPrincipal, RequireStepUp } from '../auth/auth.decorators.js';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import { DocumentsService } from './documents.service.js';

@ApiTags('Documents & Versions')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing, invalid, or expired bearer session.' })
@ApiForbiddenResponse({ description: 'Insufficient permission, scope, clearance, or MFA.' })
@Controller('documents')
export class DocumentsController {
  constructor(
    @Inject(DocumentsService)
    private readonly service: DocumentsService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Search and list documents filtered strictly by authorised scope and clearance',
  })
  listDocuments(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() rawQuery: Record<string, unknown>,
  ) {
    const parsed = documentListQuerySchema.safeParse(rawQuery);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid document query.',
      });
    }
    return this.service.listDocuments(principal, parsed.data);
  }

  @Post('share')
  @RequireStepUp()
  @ApiOperation({ summary: 'Grant a workspace member access to selected documents together' })
  shareDocuments(@CurrentPrincipal() principal: AuthenticatedPrincipal, @Body() rawBody: unknown) {
    const parsed = shareDocumentsSchema.safeParse(rawBody);
    if (!parsed.success)
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid selection.',
      });
    return this.service.shareDocuments(principal, parsed.data);
  }

  @Post('archive')
  @RequireStepUp()
  @ApiOperation({ summary: 'Archive selected documents together with a reason' })
  archiveDocuments(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() rawBody: unknown,
  ) {
    const parsed = archiveDocumentsSchema.safeParse(rawBody);
    if (!parsed.success)
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid selection.',
      });
    return this.service.archiveDocuments(principal, parsed.data);
  }

  @Post('move')
  @ApiOperation({ summary: 'Move documents between folders or compatible libraries' })
  moveDocuments(@CurrentPrincipal() principal: AuthenticatedPrincipal, @Body() rawBody: unknown) {
    const parsed = moveDocumentsSchema.safeParse(rawBody);
    if (!parsed.success)
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid move.',
      });
    return this.service.moveDocuments(principal, parsed.data);
  }

  @Patch(':documentId/favourite')
  @ApiOperation({ summary: 'Set current membership favourite on a readable document' })
  setFavourite(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('documentId', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    const parsed = favouriteSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Expected a favourite flag.');
    return this.service.setFavourite(principal, id, parsed.data.favourite);
  }
  @Post()
  @ApiOperation({ summary: 'Register a new document and allocate an atomic reference number' })
  registerDocument(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() rawBody: unknown,
  ) {
    const parsed = registerDocumentSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid document registration payload.',
      });
    }
    return this.service.registerDocument(principal, parsed.data);
  }

  @Get('lookups/members')
  @ApiOperation({
    summary:
      'List minimal active member options eligible for document ownership, access grants, or clearances',
  })
  listDocumentMemberOptions(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() rawQuery: Record<string, unknown>,
  ) {
    const parsed = memberLookupQuerySchema.safeParse(rawQuery);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid member lookup query.',
      });
    }
    return this.service.listDocumentMemberOptions(principal, parsed.data);
  }

  @Get(':documentId')
  @ApiOperation({ summary: 'Get authorised document detail, versions, files and capabilities' })
  getDocument(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
  ) {
    return this.service.getDocumentDetail(principal, documentId);
  }

  @Patch(':documentId')
  @ApiOperation({
    summary:
      'Update authorised document metadata or folder location (classification downgrade requires fresh MFA)',
  })
  updateDocument(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = updateDocumentSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid document update payload.',
      });
    }
    return this.service.updateDocument(principal, documentId, parsed.data);
  }

  @Post(':documentId/archive')
  @RequireStepUp()
  @ApiOperation({ summary: 'Archive a document while preserving versions, files and audit trail' })
  archiveDocument(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = docReasonSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Archive reason is required.',
      });
    }
    return this.service.archiveDocument(principal, documentId, parsed.data.reason);
  }

  @Get(':documentId/versions')
  @ApiOperation({ summary: 'List immutable version history for an authorised document' })
  listVersions(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
  ) {
    return this.service.listVersions(principal, documentId);
  }

  @Get(':documentId/activity')
  @ApiOperation({ summary: 'List authorised immutable audit activity for a document' })
  listActivity(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
  ) {
    return this.service.listActivity(principal, documentId);
  }

  @Post(':documentId/versions')
  @ApiOperation({ summary: 'Create a new draft revision without overwriting previous versions' })
  createVersion(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = createDocumentVersionSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid document version payload.',
      });
    }
    return this.service.createVersion(principal, documentId, parsed.data);
  }
}
