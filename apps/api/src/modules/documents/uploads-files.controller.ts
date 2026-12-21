import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { initiateUploadSchema } from '@v1-docstor/contracts';
import type { Response } from 'express';
import { CurrentPrincipal } from '../auth/auth.decorators.js';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import { UploadsFilesService } from './uploads-files.service.js';

@ApiTags('Document Uploads & Secure Retrieval')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing, invalid, or expired bearer session.' })
@ApiForbiddenResponse({
  description: 'Insufficient permission, scope, clearance, or quarantined file.',
})
@Controller()
export class UploadsFilesController {
  constructor(
    @Inject(UploadsFilesService)
    private readonly service: UploadsFilesService,
  ) {}

  @Post('uploads')
  @ApiOperation({
    summary:
      'Reserve storage quota atomically and issue a bounded signed upload URL to private quarantine',
  })
  initiateUpload(@CurrentPrincipal() principal: AuthenticatedPrincipal, @Body() rawBody: unknown) {
    const parsed = initiateUploadSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid upload initiation payload.',
      });
    }
    return this.service.initiateUpload(principal, parsed.data);
  }

  @Get('uploads/:uploadId')
  @ApiOperation({ summary: 'Get upload session and file processing/quarantine status' })
  getUploadStatus(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('uploadId', new ParseUUIDPipe()) uploadId: string,
  ) {
    return this.service.getUploadStatus(principal, uploadId);
  }

  @Post('uploads/:uploadId/complete')
  @ApiOperation({
    summary: 'Idempotently trigger validation, malware scanning and promotion for an upload',
  })
  completeUpload(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('uploadId', new ParseUUIDPipe()) uploadId: string,
  ) {
    return this.service.completeUpload(principal, uploadId);
  }

  @Post('uploads/:uploadId/cancel')
  @ApiOperation({ summary: 'Cancel an initiated upload session and release reserved quota' })
  cancelUpload(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('uploadId', new ParseUUIDPipe()) uploadId: string,
  ) {
    return this.service.cancelUpload(principal, uploadId);
  }

  @Get('documents/:documentId/files/:fileId/preview')
  @ApiOperation({ summary: 'Stream an authorised available file with safe inline preview headers' })
  async previewFile(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
    @Param('fileId', new ParseUUIDPipe()) fileId: string,
    @Res() res: Response,
  ) {
    const file = await this.service.streamAuthorizedFile(principal, documentId, fileId, 'inline');
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `inline; filename="${file.filename.replace(/"/g, '')}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Security-Policy',
      "sandbox; default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'",
    );
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.send(file.buffer);
  }

  @Get('documents/:documentId/files/:fileId/stream-download')
  @ApiOperation({
    summary:
      'Stream an authorised available file as attachment (used for immediate revocation on Highly Restricted docs)',
  })
  async streamDownloadFile(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
    @Param('fileId', new ParseUUIDPipe()) fileId: string,
    @Res() res: Response,
  ) {
    const file = await this.service.streamAuthorizedFile(
      principal,
      documentId,
      fileId,
      'attachment',
    );
    res.setHeader('Content-Type', file.contentType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${file.filename.replace(/"/g, '')}"`,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.send(file.buffer);
  }

  @Post('documents/:documentId/files/:fileId/download')
  @ApiOperation({
    summary:
      'Authorise download and issue short-lived signed URL (or stream_required for Highly Restricted)',
  })
  authorizeDownload(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
    @Param('fileId', new ParseUUIDPipe()) fileId: string,
  ) {
    return this.service.authorizeDownload(principal, documentId, fileId);
  }
}
