# Controlled document approvals

## Set up a group

1. Give the relevant people scoped roles and classification clearance. Review requires active membership, `task:read`, `document:read` and `document:preview` within scope. Publication also requires `document:approve`. Foundational templates include **Executive Approver** (`executive_approver`, tenant or company scope — suitable for Group MDs, CEOs, or Subsidiary Directors and customisable per tenant) and **Document Controller**. Review a role's powers before assigning it. A department's service coverage grants no access by itself.
2. Open **Administration → Approvals → Approval authorities**. An administrator with both `rbac:manage` and `tenant:configure` at workspace scope can appoint someone else, change their appointment or revoke it. These actions require a reason and fresh MFA. Each member has one appointment. A member without one starts at level 0 for submission.
3. Pick a named authority tier — **Team Lead / Supervisor (20)**, **Department / Functional Head (40)** (e.g., Group HR, leave company/department blank for group-wide work and restrict by category if appropriate), **Company / Subsidiary Director (60)**, **Senior Group Director (80)**, or **Workspace Executive (100)** for the top executive — or enter a custom rank from `1–99`. A department restriction matches the owning department on the document. **Workspace Executive (100)** covers current and future companies and categories within the executive's permissions and clearance. Enable **Executive oversight** for visibility into open work. Oversight cannot sign another person's task.
4. Open **Routing rules**. The first matching rule wins in this order — company and category, workspace category, company default, workspace default. Without an explicit rule, flexible routing applies with self-approval disabled. Missing eligible people block submission. Publishing a replacement rule preserves existing submissions and their routes. An executive exception must still match the active rule when exercised and at publication.

## Choose a route

- **Direct** sends the selected revision to one higher approver. An HR associate can choose the MD directly.
- **Flexible** allows a higher approver to sign or forward to someone more senior. A reviewer who cannot publish needs a higher approver to forward to.
- **Mandatory** requires different people for each ordered role. Put any reviews first and finish with approval. Only the final approval releases the document. Mandatory routes exclude executive exceptions.

## When there is no board chair

Self-approval is disabled by default. A separate administrator can enable an exception for an appropriate scope. An appointed level 100 executive cannot enable an exception for themselves. Select **Independent review** to require another eligible person to recommend approval first, or select **Executive self-approval** for direct executive sign-off. Both require fresh MFA and a recorded justification. The executive selects their own name at submission, then confirms a separate decision. The workflow records `document.approval.executive_self_approved` in the audit trail. **My Tasks → Executive self-approvals** lists qualifying decisions for authorised oversight and workspace audit users with task and document access.

## Submit, decide and publish

- Open a controlled document's **Approval** tab after the draft files have passed scanning and promotion. Submission needs `document:update` and access to the working revision. Choose the recipient or participants, add an optional message, due date or publication time, and submit. The date controls use the browser's time zone and send UTC timestamps.
- The header bell shows assigned work. **My Tasks** links to the document's Approval tab. The submitter can follow open, returned and rejected work under **Sent by me**. A return, rejection or withdrawal closes that attempt. Create a new draft revision before submitting again.
- Decisions require fresh MFA. Forwarding, reassignment, return, rejection and withdrawal require reasons. A stale request ID or turn cannot advance a task twice. An authorised administrator or oversight executive with access can withdraw or reassign eligible tasks. Loss of authority can require intervention by the submitter.
- Submitted revisions are locked. The existing effective revision stays current for readers. Release atomically replaces it and records publication. Future releases use the document worker and require `DOCUMENT_WORKER_ENABLED` on a running worker. If publication eligibility is lost, withdraw the approved request and resubmit a new revision after resolving the issue.
- General documents automatically become `effective` once all files on the revision pass malware scanning and promotion (no approval workflow required). Draft or unsubmitted general documents without approval history can be switched to `controlled` under **Edit metadata** to unlock the **Approval** tab. The bell is a task list. Email delivery, unread notifications and review or expiry reminders are separate phases.

## Deployment and checks

Apply migrations `0014_approval_workflows.sql` and `0015_executive_approver_role_template.sql` before deploying the application. No real appointments are seeded. See **Document approvals** in Swagger for request and response schemas. Run `pnpm --filter @v1-docstor/api test:approvals` against an isolated development database after migration. This creates temporary synthetic identities and a tenant, exercises the service under the restricted runtime role, rolls back workflow changes and removes the test records. It requires development database configuration. It does not exercise a live user's MFA or upload a real file.
