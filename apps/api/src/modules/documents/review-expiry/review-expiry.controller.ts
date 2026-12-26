import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import {
  completeReviewSchema,
  escalateReviewSchema,
  reviewExpiryListQuerySchema,
  updateReviewScheduleSchema,
} from '@v1-docstor/contracts';
import { CurrentPrincipal } from '../../auth/auth.decorators.js';
import type { AuthenticatedPrincipal } from '../../auth/auth.types.js';
import { ReviewExpiryService } from './review-expiry.service.js';

@ApiTags('Review & Expiry Governance')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing, invalid, or expired bearer session.' })
@Controller('review-expiry')
export class ReviewExpiryController {
  constructor(@Inject(ReviewExpiryService) private readonly reviewExpiry: ReviewExpiryService) {}

  @Get()
  @ApiOperation({ summary: 'List authorised documents with periodic review and expiry status' })
  listReviewExpiry(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() rawQuery: Record<string, unknown>,
  ) {
    const parsed = reviewExpiryListQuerySchema.safeParse(rawQuery);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid review & expiry query.',
      });
    }
    return this.reviewExpiry.listOverview(principal, parsed.data);
  }

  @Get(':documentId')
  @ApiOperation({ summary: 'Get review schedule, expiry status and history for a document' })
  getDocumentReview(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
  ) {
    return this.reviewExpiry.getDocumentReview(principal, documentId);
  }

  @Put(':documentId/schedule')
  @ApiOperation({ summary: 'Configure periodic review dates, reviewer, reminders and expiry' })
  updateDocumentReviewSchedule(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = updateReviewScheduleSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid review schedule payload.',
      });
    }
    return this.reviewExpiry.updateSchedule(principal, documentId, parsed.data);
  }

  @Post(':documentId/complete')
  @ApiOperation({ summary: 'Record completion of a periodic document review' })
  completeDocumentReview(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = completeReviewSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid review completion payload.',
      });
    }
    return this.reviewExpiry.completeReview(principal, documentId, parsed.data);
  }

  @Post(':documentId/escalate')
  @ApiOperation({ summary: 'Escalate an overdue or upcoming periodic review' })
  escalateDocumentReview(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = escalateReviewSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid escalation payload.',
      });
    }
    return this.reviewExpiry.escalateReview(principal, documentId, parsed.data);
  }
}
