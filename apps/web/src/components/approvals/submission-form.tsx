'use client';
import { Alert, Button, DatePicker, Form, Input, Select } from 'antd';
type DateValue = { toISOString(): string };
import {
  formatAuthorityLevel,
  type ApprovalPanel,
  type ApprovalSubmission,
  type Participant,
} from '@v1-docstor/contracts';
interface Values {
  recipient?: string;
  reviewer?: string;
  steps?: string[];
  message?: string;
  dueAt?: DateValue;
  effectiveAt?: DateValue;
}
const options = (people: Participant[], me: string) =>
  people.map((p) => ({
    value: p.id,
    label:
      p.name +
      ' · ' +
      formatAuthorityLevel(p.level) +
      (p.id === me
        ? ' · Executive self-approval'
        : p.canPublish
          ? ' · Can publish'
          : ' · Review and forward'),
  }));
export function SubmissionForm({
  panel: p,
  pending,
  onSubmit,
}: {
  panel: ApprovalPanel;
  pending: boolean;
  onSubmit: (input: ApprovalSubmission) => void;
}) {
  const [form] = Form.useForm<Values>();
  const self = Form.useWatch('recipient', form) === p.ownId;
  const selected = Form.useWatch('steps', form);
  const mandatory = p.rule.mode === 'mandatory';
  const independent = self && p.rule.policy === 'independent';
  const recipientOptions = options(p.participants, p.ownId);
  return (
    <Form
      layout="vertical"
      form={form}
      onFinish={(values) => {
        const participants = mandatory
          ? values.steps!
          : independent
            ? [values.reviewer!, values.recipient!]
            : [values.recipient!];
        onSubmit({
          versionId: p.versionId,
          ruleId: p.rule.id,
          participants,
          message: values.message ?? '',
          dueAt: values.dueAt?.toISOString() ?? null,
          effectiveAt: values.effectiveAt?.toISOString() ?? null,
        });
      }}
    >
      {mandatory ? (
        p.rule.steps.map((step, i) => {
          const choices = p.participants.filter(
            (person) =>
              !selected?.some((other, index) => index !== i && other === person.id) &&
              person.roleIds.includes(step.roleId) &&
              (step.kind === 'review' || (person.canPublish && person.level > p.myLevel)),
          );
          return (
            <Form.Item
              key={i}
              label={`Step ${i + 1} · ${step.kind === 'review' ? 'Reviewer' : 'Approver'}`}
              name={['steps', i]}
              rules={[{ required: true, message: 'Choose an eligible person.' }]}
              extra={
                !choices.length
                  ? 'No eligible participant for this role. Contact your administrator.'
                  : undefined
              }
            >
              <Select
                showSearch={{ optionFilterProp: 'label' }}
                options={options(choices, p.ownId)}
                placeholder="Search by name"
              />
            </Form.Item>
          );
        })
      ) : (
        <Form.Item
          label={p.rule.mode === 'flexible' ? 'Send to reviewer or approver' : 'Send to approver'}
          name="recipient"
          rules={[{ required: true, message: 'Choose a recipient.' }]}
          extra={
            !recipientOptions.length
              ? 'No eligible senior officer. Check appointments, roles and clearance.'
              : p.rule.mode === 'flexible'
                ? 'The recipient may forward to a higher approver.'
                : 'The recipient makes the final decision.'
          }
        >
          <Select
            showSearch={{ optionFilterProp: 'label' }}
            placeholder="Search eligible people"
            options={recipientOptions}
          />
        </Form.Item>
      )}
      {self ? (
        <Alert
          showIcon
          type="warning"
          className="mb-4"
          title="Executive self-approval"
          description={
            independent
              ? 'An independent reviewer must recommend this revision before you can approve it.'
              : 'Your decision requires a justification and fresh MFA. It will appear in the executive report.'
          }
        />
      ) : null}
      {independent ? (
        <Form.Item
          label="Independent reviewer"
          name="reviewer"
          preserve={false}
          rules={[{ required: true }]}
        >
          <Select
            showSearch={{ optionFilterProp: 'label' }}
            options={options(p.reviewers, p.ownId)}
            placeholder="Choose an independent reviewer"
          />
        </Form.Item>
      ) : null}
      <Form.Item name="message" label="Message to recipient">
        <Input.TextArea maxLength={1000} rows={2} />
      </Form.Item>
      <div className="grid gap-3 sm:grid-cols-2">
        <Form.Item name="dueAt" label="Decision due">
          <DatePicker showTime className="w-full" placeholder="Optional" />
        </Form.Item>
        <Form.Item name="effectiveAt" label="Publish on" extra="Times use your device time zone.">
          <DatePicker showTime className="w-full" placeholder="On final approval" />
        </Form.Item>
      </div>
      <Button type="primary" loading={pending} htmlType="submit">
        Submit {p.version} for approval
      </Button>
    </Form>
  );
}
