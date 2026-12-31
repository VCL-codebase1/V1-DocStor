import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  approvalAuthoritySchema,
  approvalRuleSchema,
  approvalSubmissionSchema,
  approvalDecisionSchema,
} from '@v1-docstor/contracts';
import { CurrentPrincipal, RequireStepUp } from '../../auth/auth.decorators.js';
import type { AuthenticatedPrincipal } from '../../auth/auth.types.js';
import { ApprovalsService } from './approvals.service.js';

@ApiTags('Document approvals')
@ApiBearerAuth()
@Controller()
export class ApprovalsController {
  constructor(@Inject(ApprovalsService) private readonly service: ApprovalsService) {}
  @Get('approvals/configuration')
  @ApiOperation({ summary: 'View workspace approval rules and appointments' })
  approvalConfiguration(@CurrentPrincipal() p: AuthenticatedPrincipal) {
    return this.service.configuration(p);
  }
  @Get('approvals/tasks')
  @ApiOperation({ summary: 'List assigned tasks, sent submissions and executive oversight' })
  approvalInbox(@CurrentPrincipal() p: AuthenticatedPrincipal) {
    return this.service.list(p);
  }
  @Get('documents/:documentId/approval')
  @ApiOperation({ summary: 'Get a revision, eligible participants, actions and workflow history' })
  approvalPanel(
    @CurrentPrincipal() p: AuthenticatedPrincipal,
    @Param('documentId', ParseUUIDPipe) id: string,
  ) {
    return this.service.panel(p, id);
  }
  @Post('approvals/authorities')
  @RequireStepUp()
  @ApiOperation({ summary: 'Set or revoke scoped approval authority' })
  appointAuthority(@CurrentPrincipal() p: AuthenticatedPrincipal, @Body() body: unknown) {
    const parsed = approvalAuthoritySchema.safeParse(body);
    if (!parsed.success)
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid approval input.',
      });
    return this.service.configure(p, parsed.data);
  }
  @Post('approvals/rules')
  @RequireStepUp()
  @ApiOperation({ summary: 'Publish a workspace or category approval process' })
  publishApprovalRule(@CurrentPrincipal() p: AuthenticatedPrincipal, @Body() body: unknown) {
    const parsed = approvalRuleSchema.safeParse(body);
    if (!parsed.success)
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid approval input.',
      });
    return this.service.configure(p, parsed.data);
  }
  @Post('documents/:documentId/approval/submit')
  @ApiOperation({ summary: 'Submit the latest scanned revision for approval' })
  submitApproval(
    @CurrentPrincipal() p: AuthenticatedPrincipal,
    @Param('documentId', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    const parsed = approvalSubmissionSchema.safeParse(body);
    if (!parsed.success)
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid approval input.',
      });
    return this.service.submit(p, id, parsed.data);
  }
  @Post('documents/:documentId/approval/decision')
  @RequireStepUp()
  @ApiOperation({ summary: 'Decide, escalate, return or withdraw the current task' })
  decideApproval(
    @CurrentPrincipal() p: AuthenticatedPrincipal,
    @Param('documentId', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    const parsed = approvalDecisionSchema.safeParse(body);
    if (!parsed.success)
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid approval input.',
      });
    return this.service.decide(p, id, parsed.data);
  }
}
