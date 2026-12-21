import { BadRequestException, Body, Controller, Get, Inject, Patch, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { tenantAuditQuerySchema, updateTenantSettingsSchema } from '@v1-docstor/contracts';
import { z } from 'zod';
import { CurrentPrincipal, RequireStepUp } from '../auth/auth.decorators.js';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import { TenantAdminService } from './tenant-admin.service.js';

@ApiTags('Tenant Administration')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing, invalid, expired, or revoked bearer session.' })
@ApiForbiddenResponse({ description: 'Insufficient permission, scope, or MFA assurance.' })
@Controller()
export class TenantAdminController {
  constructor(
    @Inject(TenantAdminService)
    private readonly service: TenantAdminService,
  ) {}

  @Get('tenant/overview')
  @ApiOperation({ summary: 'Get authorised live Tenant Administration overview metrics' })
  @ApiOkResponse({ description: 'Live database-derived tenant overview.' })
  getOverview(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.service.getOverview(principal);
  }

  @Get('tenant/settings')
  @ApiOperation({ summary: 'Read tenant settings and platform-controlled quota summary' })
  getSettings(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.service.getSettings(principal);
  }

  @Patch('tenant/settings')
  @RequireStepUp()
  @ApiOperation({
    summary: 'Update tenant-controlled settings (requires fresh AAL2 step-up MFA)',
  })
  updateSettings(@CurrentPrincipal() principal: AuthenticatedPrincipal, @Body() rawBody: unknown) {
    const parsed = updateTenantSettingsSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid tenant settings payload.',
      });
    }
    return this.service.updateSettings(principal, parsed.data);
  }

  @Get('tenant/onboarding')
  @ApiOperation({ summary: 'Get database-derived tenant onboarding checklist milestones' })
  getOnboarding(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.service.getOnboarding(principal);
  }

  @Patch('tenant/onboarding/dismiss')
  @ApiOperation({ summary: 'Dismiss completed setup for the current administrator' })
  dismiss(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.service.getOnboarding(principal, true);
  }

  @Get('dashboard/overview')
  @ApiOperation({
    summary: 'Get scope-filtered live Master Tenant Dashboard summary (zero synthetic fallback)',
  })
  @ApiQuery({ name: 'companyId', required: false, type: String })
  @ApiQuery({ name: 'report', required: false, type: Boolean })
  getDashboardOverview(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query('report') report?: string,
    @Query('companyId') companyId?: string,
  ) {
    if (report !== undefined && report !== 'true' && report !== 'false')
      throw new BadRequestException('Invalid report flag');
    if (companyId !== undefined && !z.string().uuid().safeParse(companyId).success)
      throw new BadRequestException('Invalid company');
    return this.service.getDashboardOverview(principal, report === 'true', companyId);
  }

  @Get('audit/events')
  @ApiQuery({ name: 'actor', required: false, type: String })
  @ApiQuery({ name: 'category', required: false, type: String })
  @ApiQuery({ name: 'resource', required: false, type: String })
  @ApiQuery({ name: 'companyId', required: false, type: String })
  @ApiQuery({ name: 'fromDate', required: false, type: String })
  @ApiQuery({ name: 'toDate', required: false, type: String })
  @ApiOperation({ summary: 'Query immutable tenant administrative audit events within scope' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'pageSize', required: false, type: Number })
  @ApiQuery({ name: 'eventType', required: false, type: String })
  @ApiQuery({ name: 'outcome', required: false, enum: ['success', 'denied', 'failure'] })
  @ApiQuery({ name: 'search', required: false, type: String })
  listAuditEvents(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() rawQuery: Record<string, unknown>,
  ) {
    const parsed = tenantAuditQuerySchema.safeParse(rawQuery);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid audit query parameters.',
      });
    }
    return this.service.listAuditEvents(principal, parsed.data);
  }
}
