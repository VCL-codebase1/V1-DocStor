import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { ApprovalAction, ApprovalRule, Participant } from '@v1-docstor/contracts';

export interface Step {
  id: string;
  kind: 'review' | 'approve';
  roleId?: string;
  forwardedByLevel?: number;
}
export interface Routing {
  rule: ApprovalRule;
  people: Participant[];
  submitterId: string;
  submitterLevel: number;
  authors: string[];
}
export function eligible(ctx: Routing, kind: Step['kind'], roleId?: string) {
  return ctx.people.filter(
    (p) =>
      p.id !== ctx.submitterId &&
      !ctx.authors.includes(p.id) &&
      (kind === 'review' || p.canPublish) &&
      (!roleId || p.roleIds.includes(roleId)),
  );
}
export function executive(ctx: Routing) {
  return (
    ctx.rule.mode !== 'mandatory' &&
    ctx.rule.policy !== 'strict' &&
    ctx.people.some((p) => p.id === ctx.submitterId && p.level === 100 && p.canPublish)
  );
}
export function recipients(ctx: Routing) {
  const required = ctx.rule.mode === 'mandatory';
  const highest = Math.max(0, ...eligible(ctx, 'approve').map((p) => p.level));
  return ctx.people.filter((p) => {
    if (p.id === ctx.submitterId) return executive(ctx);
    if (ctx.authors.includes(p.id)) return false;
    return (
      required ||
      (p.level > ctx.submitterLevel &&
        (p.canPublish || (ctx.rule.mode === 'flexible' && p.level < highest)))
    );
  });
}
export function plan(ctx: Routing, ids: string[]): { route: Step[]; selfApproval: boolean } {
  const deny = (): never => {
    throw new ForbiddenException(
      'Select eligible participants for every step. Self-approval is restricted.',
    );
  };
  if (!ids.length || new Set(ids).size !== ids.length) return deny();
  const { rule } = ctx;
  if (rule.mode === 'mandatory') {
    if (
      !rule.steps.length ||
      ids.length !== rule.steps.length ||
      rule.steps.at(-1)?.kind !== 'approve'
    )
      return deny();
    const route = rule.steps.map((s, i) => {
      const person = eligible(ctx, s.kind, s.roleId).find((p) => p.id === ids[i]);
      if (!person || (s.kind === 'approve' && person.level <= ctx.submitterLevel)) return deny();
      return { ...s, id: person.id };
    });
    return { route, selfApproval: false };
  }
  if (ids.at(-1) === ctx.submitterId) {
    if (!executive(ctx)) return deny();
    const route: Step[] = [];
    if (rule.policy === 'independent') {
      if (ids.length !== 2 || !eligible(ctx, 'review').some((p) => p.id === ids[0])) return deny();
      route.push({ id: ids[0]!, kind: 'review' });
    } else if (ids.length !== 1) return deny();
    route.push({ id: ctx.submitterId, kind: 'approve' });
    return { route, selfApproval: true };
  }
  const target = recipients(ctx).find((p) => p.id === ids[0]);
  if (ids.length !== 1 || !target) return deny();
  if (!target.canPublish && !eligible(ctx, 'approve').some((p) => p.level > target.level))
    throw new BadRequestException('No higher approver is available after this reviewer.');
  return {
    route: [{ id: target.id, kind: target.canPublish ? 'approve' : 'review' }],
    selfApproval: false,
  };
}

export interface OpenRequest {
  id: string;
  documentId: string;
  versionId: string;
  assigneeId: string;
  submitterId: string;
  turn: number;
  route: Step[];
  position: number;
  state: string;
  selfApproval: boolean;
  mode: ApprovalRule['mode'];
  policy: ApprovalRule['policy'];
  effectiveAt: string | null;
  ruleId: string | null;
}
export function decisionOptions(
  ctx: Routing,
  q: OpenRequest,
  actorId: string,
  canIntervene: boolean,
) {
  const actions: ApprovalAction[] = [];
  const targets: Participant[] = [];
  if (q.state === 'approved')
    return {
      actions: actorId === q.submitterId || canIntervene ? ['withdraw' as const] : [],
      targets,
    };
  const step = q.route[q.position];
  if (actorId === q.submitterId || canIntervene) actions.push('withdraw');
  if (!step || step.id !== q.assigneeId || (q.selfApproval && q.ruleId !== ctx.rule.id))
    return { actions, targets };
  const current = ctx.people.find((p) => p.id === q.assigneeId);
  const assigned = actorId === q.assigneeId;
  const independent = q.selfApproval && step.kind === 'review';
  const validSelf =
    q.selfApproval &&
    executive(ctx) &&
    ctx.rule.policy === q.policy &&
    step.kind === 'approve' &&
    (q.policy !== 'independent' ||
      (q.position === 1 && q.route[0]?.kind === 'review' && q.route[0].id !== actorId)) &&
    actorId === q.submitterId;
  const validOther = eligible(ctx, step.kind, step.roleId).some(
    (p) =>
      p.id === actorId &&
      (independent ||
        (q.mode === 'mandatory' && step.kind === 'review') ||
        p.level > Math.max(ctx.submitterLevel, step.forwardedByLevel ?? 0)),
  );
  if (assigned && current && (validSelf || validOther)) {
    if (!validSelf) actions.push('return', 'reject');
    if (step.kind === 'approve') actions.push('approve');
    else if (q.position + 1 < q.route.length) actions.push('recommend');
    if (q.mode === 'flexible' && !q.selfApproval) {
      targets.push(
        ...eligible(ctx, 'approve').filter(
          (p) => p.level > current.level && !q.route.some((s) => s.id === p.id),
        ),
      );
      if (targets.length) actions.push('forward');
    }
  } else if (canIntervene && !assigned && !q.selfApproval) {
    targets.push(
      ...eligible(ctx, step.kind, step.roleId).filter(
        (p) =>
          p.id !== actorId &&
          !q.route.some((s) => s.id === p.id) &&
          ((step.kind === 'review' && q.mode === 'mandatory') ||
            p.level >
              Math.max(
                ctx.submitterLevel,
                step.forwardedByLevel ?? 0,
                ...q.route
                  .slice(0, q.position)
                  .map((s) =>
                    q.mode === 'flexible' ? (ctx.people.find((x) => x.id === s.id)?.level ?? 0) : 0,
                  ),
              )),
      ),
    );
    if (targets.length) actions.push('reassign');
  }
  return { actions, targets };
}
