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
  createFolderSchema,
  createLibrarySchema,
  docReasonSchema,
  folderListQuerySchema,
  libraryListQuerySchema,
  moveFolderSchema,
  updateFolderSchema,
  updateLibrarySchema,
} from '@v1-docstor/contracts';
import { CurrentPrincipal, RequireStepUp } from '../auth/auth.decorators.js';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import { LibrariesFoldersService } from './libraries-folders.service.js';

@ApiTags('Document Libraries & Folders')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing, invalid, or expired bearer session.' })
@ApiForbiddenResponse({ description: 'Insufficient permission, scope, or MFA.' })
@Controller()
export class LibrariesFoldersController {
  constructor(
    @Inject(LibrariesFoldersService)
    private readonly service: LibrariesFoldersService,
  ) {}

  @Get('libraries')
  @ApiOperation({ summary: 'List authorised tenant and company document libraries' })
  listLibraries(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() rawQuery: Record<string, unknown>,
  ) {
    const parsed = libraryListQuerySchema.safeParse(rawQuery);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid library query.',
      });
    }
    return this.service.listLibraries(principal, parsed.data);
  }

  @Post('libraries')
  @RequireStepUp()
  @ApiOperation({ summary: 'Create a tenant-owned or company-owned document library' })
  createLibrary(@CurrentPrincipal() principal: AuthenticatedPrincipal, @Body() rawBody: unknown) {
    const parsed = createLibrarySchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid library payload.',
      });
    }
    return this.service.createLibrary(principal, parsed.data);
  }

  @Get('libraries/:libraryId')
  @ApiOperation({ summary: 'Get authorised document library details' })
  getLibrary(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('libraryId', new ParseUUIDPipe()) libraryId: string,
  ) {
    return this.service.getLibrary(principal, libraryId);
  }

  @Patch('libraries/:libraryId')
  @RequireStepUp()
  @ApiOperation({ summary: 'Update document library metadata' })
  updateLibrary(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('libraryId', new ParseUUIDPipe()) libraryId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = updateLibrarySchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid library update payload.',
      });
    }
    return this.service.updateLibrary(principal, libraryId, parsed.data);
  }

  @Post('libraries/:libraryId/archive')
  @RequireStepUp()
  @ApiOperation({ summary: 'Archive a document library without deleting records or files' })
  archiveLibrary(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('libraryId', new ParseUUIDPipe()) libraryId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = docReasonSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Archive reason is required.',
      });
    }
    return this.service.archiveLibrary(principal, libraryId, parsed.data.reason);
  }

  @Get('libraries/:libraryId/folders')
  @ApiOperation({ summary: 'List folders inside an authorised document library' })
  listFolders(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('libraryId', new ParseUUIDPipe()) libraryId: string,
    @Query() rawQuery: Record<string, unknown>,
  ) {
    const parsed = folderListQuerySchema.safeParse(rawQuery);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid folder query.',
      });
    }
    return this.service.listFolders(principal, libraryId, parsed.data);
  }

  @Post('libraries/:libraryId/folders')
  @ApiOperation({ summary: 'Create a folder or subfolder within a document library' })
  createFolder(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('libraryId', new ParseUUIDPipe()) libraryId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = createFolderSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid folder payload.',
      });
    }
    return this.service.createFolder(principal, libraryId, parsed.data);
  }

  @Patch('folders/:folderId')
  @ApiOperation({ summary: 'Rename or update folder metadata' })
  updateFolder(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('folderId', new ParseUUIDPipe()) folderId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = updateFolderSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid folder update payload.',
      });
    }
    return this.service.updateFolder(principal, folderId, parsed.data);
  }

  @Post('folders/:folderId/move')
  @ApiOperation({ summary: 'Move a folder within the same library (cycle-protected)' })
  moveFolder(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('folderId', new ParseUUIDPipe()) folderId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = moveFolderSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid folder move payload.',
      });
    }
    return this.service.moveFolder(principal, folderId, parsed.data);
  }

  @Post('folders/:folderId/archive')
  @RequireStepUp()
  @ApiOperation({ summary: 'Archive a folder without cascade-deleting contained documents' })
  archiveFolder(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('folderId', new ParseUUIDPipe()) folderId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = docReasonSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Archive reason is required.',
      });
    }
    return this.service.archiveFolder(principal, folderId, parsed.data.reason);
  }
}
