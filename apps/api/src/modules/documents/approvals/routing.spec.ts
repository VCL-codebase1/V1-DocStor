import {
  approvalAuthoritySchema,
  approvalRuleSchema,
  approvalDecisionSchema,
  type Participant,
} from '@v1-docstor/contracts';
import { plan, decisionOptions, type Routing, type OpenRequest } from './routing.js';

const person = (id: string, level: number, canPublish = true): Participant => ({
  id,
  name: id,
  level,
  canPublish,
  roleIds: [id],
});
function setup(): Routing {
  return {
    rule: {
      id: null,
      companyId: null,
      categoryId: null,
      mode: 'flexible',
      policy: 'strict',
      steps: [],
    },
    submitterId: 'associate',
    submitterLevel: 5,
    authors: ['owner'],
    people: [
      person('associate', 5),
      person('owner', 70),
      person('peer', 5),
      person('hr', 50),
      person('md', 100),
      person('reviewer', 10, false),
    ],
  };
}
function request(ctx: Routing, ids: string[]): OpenRequest {
  return {
    id: 'request',
    documentId: 'doc',
    versionId: 'revision',
    assigneeId: ids[0]!,
    submitterId: ctx.submitterId,
    turn: 1,
    position: 0,
    state: 'pending_approval',
    mode: ctx.rule.mode,
    policy: ctx.rule.policy,
    effectiveAt: null,
    ruleId: ctx.rule.id,
    ...plan(ctx, ids),
  };
}
describe('controlled document routing', () => {
  it('supports direct submission to the MD and limits direct routes to publishers', () => {
    const ctx = setup();
    ctx.rule.mode = 'direct';
    expect(plan(ctx, ['md']).route).toEqual([{ id: 'md', kind: 'approve' }]);
    expect(() => plan(ctx, ['reviewer'])).toThrow();
    expect(decisionOptions(ctx, request(ctx, ['hr']), 'hr', false).actions).not.toContain(
      'forward',
    );
  });
  it.each(['peer', 'owner', 'associate', 'unknown'])('excludes %s from higher approval', (id) => {
    expect(() => plan(setup(), [id])).toThrow();
  });
  it('allows HR to publish or forward only to a higher independent approver', () => {
    const ctx = setup(),
      q = request(ctx, ['hr']);
    const options = decisionOptions(ctx, q, 'hr', false);
    expect(options.actions).toEqual(
      expect.arrayContaining(['approve', 'forward', 'return', 'reject']),
    );
    expect(options.targets.map((p) => p.id)).toEqual(['md']);
    expect(decisionOptions(ctx, q, 'md', false).actions).toEqual([]);
    expect(decisionOptions(ctx, q, 'md', true).actions).not.toContain('approve');
  });
  it('prevents a reviewer publishing and a demoted recipient signing an escalation', () => {
    const ctx = setup(),
      q = request(ctx, ['reviewer']);
    expect(decisionOptions(ctx, q, 'reviewer', false).actions).toEqual([
      'return',
      'reject',
      'forward',
    ]);
    q.assigneeId = 'hr';
    q.position = 1;
    q.route.push({ id: 'hr', kind: 'approve', forwardedByLevel: 10 });
    ctx.people = [person('hr', 10)];
    expect(decisionOptions(ctx, q, 'hr', false).actions).toEqual([]);
  });
  it('rechecks the assigned role and authority at every mandatory step', () => {
    const ctx = setup();
    ctx.rule.mode = 'mandatory';
    ctx.rule.steps = [
      { kind: 'review', roleId: 'reviewer' },
      { kind: 'approve', roleId: 'hr' },
    ];
    expect(() => plan(ctx, ['hr', 'reviewer'])).toThrow();
    expect(() => plan(ctx, ['hr', 'hr'])).toThrow();
    expect(() => plan(ctx, ['md'])).toThrow();
    const q = request(ctx, ['reviewer', 'hr']);
    expect(decisionOptions(ctx, q, 'reviewer', false).actions).toEqual([
      'return',
      'reject',
      'recommend',
    ]);
    q.assigneeId = 'hr';
    q.position = 1;
    expect(decisionOptions(ctx, q, 'hr', false).actions).toContain('approve');
    ctx.people = [{ ...person('hr', 50), roleIds: [] }];
    expect(decisionOptions(ctx, q, 'hr', false).actions).toEqual([]);
  });
  it('requires an explicit current policy, workspace executive level and publication right', () => {
    const ctx = setup();
    ctx.submitterId = 'md';
    ctx.submitterLevel = 100;
    expect(() => plan(ctx, ['md'])).toThrow();
    ctx.rule.policy = 'executive';
    const q = request(ctx, ['md']);
    expect(decisionOptions(ctx, q, 'md', false).actions).toContain('approve');
    ctx.rule.id = 'new';
    expect(decisionOptions(ctx, q, 'md', false).actions).toEqual(['withdraw']);
    ctx.people = [person('md', 100, false)];
    expect(() => plan(ctx, ['md'])).toThrow();
    ctx.people = [person('md', 99)];
    expect(() => plan(ctx, ['md'])).toThrow();
  });
  it('requires an independent recommendation before executive sign-off', () => {
    const ctx = setup();
    ctx.submitterId = 'md';
    ctx.submitterLevel = 100;
    ctx.rule.policy = 'independent';
    expect(() => plan(ctx, ['md'])).toThrow();
    expect(() => plan(ctx, ['owner', 'md'])).toThrow();
    const q = request(ctx, ['hr', 'md']);
    expect(decisionOptions(ctx, q, 'md', true).actions).toEqual(['withdraw']);
    expect(decisionOptions(ctx, q, 'hr', false).actions).toEqual(['return', 'reject', 'recommend']);
    q.assigneeId = 'md';
    q.position = 1;
    expect(decisionOptions(ctx, q, 'md', true).actions).toContain('approve');
    q.route.shift();
    q.position = 0;
    expect(decisionOptions(ctx, q, 'md', true).actions).toEqual(['withdraw']);
  });
  it('rejects policy bypasses, unsupported oversight and blank rejection reasons', () => {
    const id = '52fcaf90-d45e-4379-9348-c58d838d7471';
    const rule = {
      companyId: null,
      categoryId: null,
      mode: 'mandatory',
      policy: 'executive',
      steps: [{ kind: 'approve', roleId: id }],
    };
    expect(approvalRuleSchema.safeParse(rule).success).toBe(false);
    expect(approvalRuleSchema.safeParse({ ...rule, policy: 'strict' }).success).toBe(true);
    expect(
      approvalAuthoritySchema.safeParse({
        membershipId: id,
        companyId: null,
        categoryId: null,
        departmentId: null,
        level: 40,
        oversight: true,
        canPublish: true,
        active: true,
        reason: 'Appointed',
      }).success,
    ).toBe(false);
    expect(
      approvalDecisionSchema.safeParse({ requestId: id, turn: 1, action: 'reject', reason: '    ' })
        .success,
    ).toBe(false);
  });
});
