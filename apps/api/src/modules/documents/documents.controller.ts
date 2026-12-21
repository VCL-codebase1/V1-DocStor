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
  ApiQuery,
  ApiBody,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  createDocumentVersionSchema,
  docReasonSchema,
  documentListQuerySchema,
  registerDocumentSchema,
  updateDocumentSchema,
} from '@v1-docstor/contracts';
import { z } from 'zod';
import { CurrentPrincipal, RequireStepUp } from '../auth/auth.decorators.js';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import { DocumentsService } from './documents.service.js';

const memberLookupQuerySchema = z.object({
  companyId: z.string().uuid().optional(),
  search: z.string().trim().max(120).optional(),
});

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
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'pageSize', required: false, type: Number })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({ name: 'libraryId', required: false, type: String })
  @ApiQuery({ name: 'folderId', required: false, type: String })
  @ApiQuery({ name: 'companyId', required: false, type: String })
  @ApiQuery({ name: 'departmentId', required: false, type: String })
  @ApiQuery({ name: 'ownerMembershipId', required: false, type: String })
  @ApiQuery({ name: 'categoryId', required: false, type: String })
  @ApiQuery({ name: 'classificationId', required: false, type: String })
  @ApiQuery({ name: 'lifecycleStatus', required: false, type: String })
  @ApiQuery({ name: 'processingStatus', required: false, type: String })
  @ApiQuery({ name: 'includeArchived', required: false, type: Boolean })
  @ApiQuery({ name: 'personal', required: false, type: String })
  @ApiQuery({ name: 'reference', required: false, type: String })
  @ApiQuery({ name: 'companyName', required: false, type: String })
  @ApiQuery({ name: 'departmentName', required: false, type: String })
  @ApiQuery({ name: 'ownerName', required: false, type: String })
  @ApiQuery({ name: 'documentType', required: false, type: String })
  @ApiQuery({ name: 'createdFrom', required: false, type: String })
  @ApiQuery({ name: 'createdTo', required: false, type: String })
  @ApiQuery({ name: 'modifiedFrom', required: false, type: String })
  @ApiQuery({ name: 'modifiedTo', required: false, type: String })
  @ApiQuery({ name: 'sort', required: false, type: String })
  @ApiQuery({ name: 'report', required: false, type: Boolean })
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

  @Patch(':documentId/favourite')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['favourite'],
      properties: { favourite: { type: 'boolean' } },
    },
  })
  @ApiOperation({ summary: 'Set current membership favourite on a readable document' })
  setFavourite(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('documentId', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    const parsed = z.object({ favourite: z.boolean() }).strict().safeParse(body);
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
