import { z } from 'zod';

const uuid = z
  .string()
  .uuid()
  .transform((v) => v.toLowerCase());
const reason = z.string().trim().min(4).max(1000);
export const executivePolicies = ['strict', 'executive', 'independent'] as const;
export const approvalModes = ['direct', 'flexible', 'mandatory'] as const;

export interface ApprovalAuthorityTier {
  level: number;
  label: string;
  summary: string;
  defaultCanPublish: boolean;
}

export const APPROVAL_AUTHORITY_TIERS: readonly ApprovalAuthorityTier[] = [
  {
    level: 20,
    label: 'Team Lead / Supervisor',
    summary: 'Reviews and recommends revisions, then forwards to a higher approver.',
    defaultCanPublish: false,
  },
  {
    level: 40,
    label: 'Department / Functional Head',
    summary: 'Group or company functional head (e.g., Head of HR, Finance, or QA).',
    defaultCanPublish: true,
  },
  {
    level: 60,
    label: 'Company / Subsidiary Director',
    summary: 'Executive head of an individual company or subsidiary.',
    defaultCanPublish: true,
  },
  {
    level: 80,
    label: 'Senior Group Director',
    summary: 'Group-level director reporting to the highest workspace executive.',
    defaultCanPublish: true,
  },
  {
    level: 100,
    label: 'Workspace Executive',
    summary: 'Highest authority (e.g., Group MD / CEO) covering all companies and categories.',
    defaultCanPublish: true,
  },
] as const;

export function getAuthorityTier(level: number): ApprovalAuthorityTier | undefined {
  return APPROVAL_AUTHORITY_TIERS.find((tier) => tier.level === level);
}

export function formatAuthorityLevel(level: number): string {
  const tier = getAuthorityTier(level);
  return tier ? `${tier.label} (${level})` : `Custom Level (${level})`;
}
export const approvalStepSchema = z
  .object({ kind: z.enum(['review', 'approve']), roleId: uuid })
  .strict();
export const approvalRuleSchema = z
  .object({
    companyId: uuid.nullable(),
    categoryId: uuid.nullable(),
    mode: z.enum(approvalModes),
    policy: z.enum(executivePolicies),
    steps: z.array(approvalStepSchema).max(12),
  })
  .strict()
  .refine(
    (v) =>
      v.mode === 'mandatory'
        ? v.steps.at(-1)?.kind === 'approve' &&
          !v.steps.some(
            (s, i) => s.kind === 'review' && v.steps.slice(0, i).some((r) => r.kind === 'approve'),
          ) &&
          v.policy === 'strict'
        : v.steps.length === 0,
    {
      message:
        'Mandatory routes require ordered reviews followed by approval, with self-approval disabled. Other routes have no fixed steps.',
    },
  );
export const approvalAuthoritySchema = z
  .object({
    membershipId: uuid,
    level: z.number().int().min(1).max(100),
    companyId: uuid.nullable(),
    departmentId: uuid.nullable(),
    categoryId: uuid.nullable(),
    canPublish: z.boolean(),
    oversight: z.boolean(),
    active: z.boolean(),
    reason,
  })
  .strict()
  .refine(
    (v) =>
      v.level === 100
        ? !v.companyId && !v.departmentId && !v.categoryId && v.canPublish
        : !v.oversight,
    {
      message:
        'Level 100 is reserved for workspace executives with publication authority. Only executives may have oversight.',
    },
  );
export const approvalSubmissionSchema = z
  .object({
    versionId: uuid,
    ruleId: uuid.nullable(),
    participants: z.array(uuid).min(1).max(12),
    message: z.string().trim().max(1000).default(''),
    dueAt: z.string().datetime().nullable(),
    effectiveAt: z.string().datetime().nullable(),
  })
  .strict();
export const approvalActions = [
  'approve',
  'recommend',
  'forward',
  'return',
  'reject',
  'withdraw',
  'reassign',
] as const;
export const approvalDecisionSchema = z
  .object({
    requestId: uuid,
    turn: z.number().int().positive(),
    action: z.enum(approvalActions),
    reason: z.string().trim().max(1000).default(''),
    targetId: uuid.optional(),
  })
  .strict()
  .refine(
    (v) =>
      ['forward', 'reassign'].includes(v.action) === Boolean(v.targetId) &&
      (['approve', 'recommend'].includes(v.action) || v.reason.length >= 4),
    { message: 'Provide a reason and select a recipient only for forwarding or reassignment.' },
  );
export type ApprovalRuleInput = z.infer<typeof approvalRuleSchema>;
export type AuthorityInput = z.infer<typeof approvalAuthoritySchema>;
export type ApprovalSubmission = z.infer<typeof approvalSubmissionSchema>;
export type ApprovalDecision = z.infer<typeof approvalDecisionSchema>;
export type ApprovalAction = ApprovalDecision['action'];
export interface ApprovalRule extends ApprovalRuleInput {
  id: string | null;
}
export interface ApprovalAuthority extends Omit<AuthorityInput, 'reason'> {
  name: string;
}
export interface ApprovalConfiguration {
  rules: ApprovalRule[];
  authorities: ApprovalAuthority[];
  members: { id: string; name: string }[];
  roles: { id: string; name: string }[];
}
export interface Participant {
  id: string;
  name: string;
  level: number;
  canPublish: boolean;
  roleIds: string[];
}
export interface ApprovalTask {
  id: string;
  documentId: string;
  versionId: string;
  title: string;
  reference: string;
  version: string;
  assigneeId: string;
  assignee: string;
  submitterId: string;
  submitter: string;
  state: string;
  mode: ApprovalRule['mode'];
  kind: 'review' | 'approve';
  turn: number;
  dueAt: string | null;
  effectiveAt: string | null;
  message: string;
  selfApproval: boolean;
}
export interface ApprovalRecord {
  action: string;
  actor: string;
  reason: string;
  at: string;
  version: string;
  recipient: string | null;
}
export interface ApprovalPanel {
  rule: ApprovalRule;
  canSubmit: boolean;
  blocker: string | null;
  ownId: string;
  versionId: string;
  version: string;
  participants: Participant[];
  reviewers: Participant[];
  myLevel: number;
  task: ApprovalTask | null;
  actions: ApprovalAction[];
  targets: Participant[];
  history: ApprovalRecord[];
}
export interface ApprovalInbox {
  assigned: ApprovalTask[];
  sent: ApprovalTask[];
  oversight: ApprovalTask[];
  executiveDecisions: ApprovalTask[];
}
