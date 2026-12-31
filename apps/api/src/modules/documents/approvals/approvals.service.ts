import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import type {
  ApprovalDecision,
  ApprovalSubmission,
  ApprovalRuleInput,
  AuthorityInput,
  ApprovalPanel,
  ApprovalAction,
} from '@v1-docstor/contracts';
import { dbRecordTenantAuditEvent, sql, type DatabaseClient } from '@v1-docstor/database';
import type { AuthenticatedPrincipal } from '../../auth/auth.types.js';
import {
  TenantScopeService,
  type TenantScopedAuthority,
} from '../../tenant-admin/tenant-scope.service.js';
import { DocumentAccessService } from '../document-access.service.js';
import { enqueueApprovalNotification } from '../../notifications/notification-dispatch.js';
import { changeConfig, config } from './configuration.js';
import { context, inbox, history, taskView } from './queries.js';
import { decisionOptions, eligible, recipients, plan } from './routing.js';
import { setRevisionState, publish } from './publication.js';

async function event(
  db: DatabaseClient,
  a: TenantScopedAuthority,
  documentId: string,
  id: string,
  turn: number,
  action: string,
  reason: string,
  recipient: string | null,
) {
  await db.execute(sql`INSERT INTO app.approval_events(tenant_id,request_id,turn,actor_id,recipient_id,action,reason)
 VALUES(${a.tenantId},${id},${turn},${a.membershipId},${recipient},${action},${reason})`);
  await dbRecordTenantAuditEvent(db, {
    tenantId: a.tenantId,
    actorUserId: a.actorUserId,
    correlationId: a.correlationId,
    eventType: 'document.approval.' + action,
    targetEntityType: 'document',
    targetEntityId: documentId,
    outcome: 'success',
    metadata: { requestId: id, turn, recipient, reason },
  });
}

@Injectable()
export class ApprovalsService {
  constructor(
    @Inject(TenantScopeService) private readonly scope: TenantScopeService,
    @Inject(DocumentAccessService) private readonly access: DocumentAccessService,
  ) {}
  configuration(p: AuthenticatedPrincipal) {
    return this.scope.runInTenant(p, config);
  }
  configure(p: AuthenticatedPrincipal, input: AuthorityInput | ApprovalRuleInput) {
    return this.scope.runInTenant(p, (db, a) => changeConfig(db, a, input));
  }
  list(p: AuthenticatedPrincipal) {
    return this.scope.runInTenant(p, (db, a) => inbox(db, a, this.access));
  }
  panel(p: AuthenticatedPrincipal, id: string): Promise<ApprovalPanel> {
    return this.scope.runInTenant(p, async (db, a) => {
      const { ctx, task, info, canIntervene, blocker } = await context(db, a, this.access, id);
      const options = task
        ? decisionOptions(ctx, task, a.membershipId, canIntervene)
        : { actions: [] as ApprovalAction[], targets: [] };
      return {
        ownId: a.membershipId,
        version: info.version,
        versionId: info.versionId,
        rule: ctx.rule,
        myLevel: ctx.submitterLevel,
        task: task ? taskView(task) : null,
        ...options,
        participants: blocker ? [] : recipients(ctx),
        reviewers: blocker ? [] : eligible(ctx, 'review'),
        history: await history(db, a.tenantId, id),
        canSubmit: !blocker,
        blocker,
      };
    });
  }
  submit(p: AuthenticatedPrincipal, id: string, input: ApprovalSubmission) {
    return this.scope.runInTenant(p, async (db, a) => {
      const t = a.tenantId;
      const { ctx, info, blocker, doc } = await context(db, a, this.access, id, true);
      if (blocker || input.versionId !== info.versionId || input.ruleId !== ctx.rule.id)
        throw new ConflictException(
          blocker ?? 'The revision or approval process changed. Refresh and try again.',
        );
      if (input.dueAt && Date.parse(input.dueAt) <= Date.now())
        throw new BadRequestException('Choose a future due date.');
      if (
        input.effectiveAt &&
        doc.expiry_date &&
        Date.parse(input.effectiveAt) >= new Date(doc.expiry_date).getTime()
      )
        throw new BadRequestException('Publication must precede expiry.');
      const { route, selfApproval } = plan(ctx, input.participants);
      const first = route[0]!;
      const state = first.kind === 'review' ? 'under_review' : 'pending_approval';
      const result =
        await db.execute(sql`INSERT INTO app.approval_requests(tenant_id,document_id,version_id,rule_id,submitter_id,assignee_id,state,mode,policy,route,self_approval,message,due_at,effective_at)
 VALUES(${t},${id},${input.versionId},${ctx.rule.id},${a.membershipId},${first.id},${state},${ctx.rule.mode},${ctx.rule.policy},${JSON.stringify(route)}::jsonb,${selfApproval},${input.message},${input.dueAt},${input.effectiveAt}) RETURNING id`);
      const requestId = String(result.rows[0]!.id);
      await db.execute(sql`UPDATE app.document_versions v SET metadata_snapshot=jsonb_build_object('title',d.title,'category',d.category_id,'classification',d.classification_id,'files',(SELECT jsonb_agg(jsonb_build_object('id',f.id,'checksum',f.sha256_checksum)) FROM app.document_files f WHERE f.tenant_id=d.tenant_id AND f.version_id=v.id))
 FROM app.documents d WHERE v.id=${input.versionId} AND v.tenant_id=${t} AND d.tenant_id=v.tenant_id AND d.id=v.document_id`);
      await setRevisionState(db, t, id, input.versionId, state);
      await event(db, a, id, requestId, 0, 'submitted', input.message, first.id);
      await enqueueApprovalNotification(db, {
        tenantId: t,
        recipientMembershipId: first.id,
        actorMembershipId: a.membershipId,
        eventType: 'approval.assigned',
        documentId: id,
        approvalRequestId: requestId,
        dedupeKey: `req:${requestId}:turn:0:assigned:${first.id}`,
      });
      return { id: requestId };
    });
  }
  decide(p: AuthenticatedPrincipal, id: string, input: ApprovalDecision) {
    return this.scope.runInTenant(p, async (db, a) => {
      const t = a.tenantId;
      const { ctx, task: q, info, canIntervene } = await context(db, a, this.access, id, true);
      if (!q || q.id !== input.requestId || input.turn !== q.turn || q.versionId !== info.versionId)
        throw new ConflictException('This task changed or was already completed.');
      const { actions, targets } = decisionOptions(ctx, q, a.membershipId, canIntervene);
      if (!actions.includes(input.action))
        throw new ForbiddenException(
          'This action is unavailable for your assignment or authority.',
        );
      const action = input.action;
      const own = action === 'approve' && q.selfApproval;
      if (own && (input.reason.length < 4 || q.ruleId !== ctx.rule.id))
        throw new BadRequestException(
          'Executive self-approval requires a current exception and a justification.',
        );
      if (['recommend', 'approve', 'forward'].includes(action) && (!info.ready || info.expired))
        throw new ConflictException('The revision is not eligible for sign-off.');
      const route = q.route;
      let position = q.position;
      if (action === 'forward' || action === 'reassign') {
        const target = targets.find((person) => person.id === input.targetId);
        if (!target) throw new BadRequestException('Select an eligible recipient.');
        if (action === 'forward') {
          route.push({
            id: target.id,
            kind: 'approve',
            forwardedByLevel: ctx.people.find((person) => person.id === q.assigneeId)!.level,
          });
          position++;
        } else route[position] = { ...route[position]!, id: target.id };
      } else if (action === 'approve' || action === 'recommend') position++;
      const next = route[position];
      const state =
        action === 'return'
          ? 'revision_required'
          : action === 'reject'
            ? 'rejected'
            : action === 'withdraw'
              ? 'withdrawn'
              : !next
                ? 'approved'
                : next.kind === 'review'
                  ? 'under_review'
                  : 'pending_approval';
      const recipient = state === 'pending_approval' || state === 'under_review' ? next!.id : null;
      const updated =
        await db.execute(sql`UPDATE app.approval_requests SET turn=turn+1,state=${state},assignee_id=${recipient ?? q.assigneeId},
 position_index=${Math.min(position, route.length - 1)},route=${JSON.stringify(route)}::jsonb WHERE tenant_id=${t} AND id=${q.id} RETURNING effective_at>now() AS scheduled`);
      await event(
        db,
        a,
        id,
        q.id,
        q.turn,
        own ? 'executive_self_approved' : action,
        input.reason,
        recipient,
      );
      await setRevisionState(db, t, id, q.versionId, state);
      if (recipient) {
        const assignEvent =
          action === 'forward'
            ? 'approval.forwarded'
            : action === 'reassign'
              ? 'approval.reassigned'
              : action === 'recommend'
                ? 'approval.recommended'
                : 'approval.assigned';
        await enqueueApprovalNotification(db, {
          tenantId: t,
          recipientMembershipId: recipient,
          actorMembershipId: a.membershipId,
          eventType: assignEvent,
          documentId: id,
          approvalRequestId: q.id,
          dedupeKey: `req:${q.id}:turn:${q.turn}:${assignEvent}:${recipient}`,
        });
      }
      if (action === 'return' || action === 'reject' || action === 'withdraw') {
        const outcomeEvent =
          action === 'return'
            ? 'approval.returned'
            : action === 'reject'
              ? 'approval.rejected'
              : 'approval.withdrawn';
        await enqueueApprovalNotification(db, {
          tenantId: t,
          recipientMembershipId: q.submitterId,
          actorMembershipId: a.membershipId,
          eventType: outcomeEvent,
          documentId: id,
          approvalRequestId: q.id,
          dedupeKey: `req:${q.id}:turn:${q.turn}:${outcomeEvent}:${q.submitterId}`,
        });
      }
      if (state === 'approved') {
        if (updated.rows[0]?.scheduled) {
          await enqueueApprovalNotification(db, {
            tenantId: t,
            recipientMembershipId: q.submitterId,
            actorMembershipId: a.membershipId,
            eventType: 'approval.approved',
            documentId: id,
            approvalRequestId: q.id,
            dedupeKey: `req:${q.id}:turn:${q.turn}:approved:${q.submitterId}`,
          });
          await db.execute(sql`INSERT INTO app.document_processing_jobs(tenant_id,job_type,idempotency_key,payload,run_after)
 VALUES(${t},'publish_revision',${'publish-' + q.id},${JSON.stringify({ requestId: q.id, documentId: id })}::jsonb,${q.effectiveAt})`);
        } else await publish(db, t, id, q.id);
      }
      return { id: q.id };
    });
  }
}
