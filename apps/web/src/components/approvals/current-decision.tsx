'use client';
import { useState } from 'react';
import { Alert, Button, Form, Input, Modal, Select, Space, Tag } from 'antd';
import {
  formatAuthorityLevel,
  type ApprovalAction,
  type ApprovalPanel,
} from '@v1-docstor/contracts';
import { useApprovalChange } from '@/hooks/documents/use-approvals';
const labels: Record<ApprovalAction, string> = {
  approve: 'Approve',
  recommend: 'Recommend approval',
  forward: 'Forward to higher approver',
  return: 'Request changes',
  reject: 'Reject',
  withdraw: 'Withdraw submission',
  reassign: 'Reassign task',
};
export function CurrentDecision({ panel: p, id }: { panel: ApprovalPanel; id: string }) {
  const mutation = useApprovalChange(id);
  const [action, setAction] = useState<ApprovalAction>();
  const task = p.task!;
  const target = action === 'forward' || action === 'reassign';
  const own = task.selfApproval && action === 'approve';
  const label = (key: ApprovalAction) =>
    key === 'approve' && task.mode !== 'mandatory'
      ? task.effectiveAt
        ? 'Approve for publication'
        : 'Approve and publish'
      : labels[key];
  return (
    <div className="space-y-3">
      <Space wrap>
        <Tag color="gold">{task.state.replaceAll('_', ' ')}</Tag>
        <strong>
          {task.submitter} → {task.assignee}
        </strong>
        {task.selfApproval ? <Tag color="orange">Executive self-approval</Tag> : null}
      </Space>
      {task.message ? <p>{task.message}</p> : null}
      {task.dueAt ? <p>Decision due {new Date(task.dueAt).toLocaleString()}</p> : null}
      {task.effectiveAt ? (
        <p>Scheduled publication {new Date(task.effectiveAt).toLocaleString()}</p>
      ) : null}
      <Space wrap>
        {p.actions.map((key) => (
          <Button
            key={key}
            type={['approve', 'recommend'].includes(key) ? 'primary' : 'default'}
            danger={key === 'reject'}
            onClick={() => setAction(key)}
          >
            {label(key)}
          </Button>
        ))}
      </Space>
      <Modal
        open={!!action}
        destroyOnHidden
        mask={{ closable: false }}
        keyboard={false}
        closable={false}
        footer={null}
        title={action ? label(action) + ' · ' + task.version : ''}
      >
        <Form
          layout="vertical"
          preserve={false}
          onFinish={(values: { targetId?: string; reason?: string }) => {
            if (action)
              mutation.mutate(
                {
                  action: 'decision',
                  data: {
                    action,
                    turn: task.turn,
                    requestId: task.id,
                    reason: values.reason ?? '',
                    targetId: values.targetId,
                  },
                },
                { onSuccess: () => setAction(undefined) },
              );
          }}
        >
          {own ? (
            <Alert
              className="mb-3"
              showIcon
              type="warning"
              title="You are approving your own submission. The justification will be recorded in the audit trail."
            />
          ) : null}
          {target ? (
            <Form.Item label="Recipient" name="targetId" rules={[{ required: true }]}>
              <Select
                showSearch={{ optionFilterProp: 'label' }}
                options={p.targets.map((t) => ({
                  value: t.id,
                  label: t.name + ' · ' + formatAuthorityLevel(t.level),
                }))}
              />
            </Form.Item>
          ) : null}
          <Form.Item
            label={own ? 'Executive justification' : 'Reason or comment'}
            name="reason"
            rules={
              own || (action !== 'approve' && action !== 'recommend')
                ? [
                    {
                      required: true,
                      min: 4,
                      whitespace: true,
                      message: 'Enter a reason of at least four characters.',
                    },
                  ]
                : []
            }
          >
            <Input.TextArea rows={3} maxLength={1000} />
          </Form.Item>
          <div className="flex justify-end gap-2">
            <Button disabled={mutation.isPending} onClick={() => setAction(undefined)}>
              Cancel
            </Button>
            <Button
              htmlType="submit"
              loading={mutation.isPending}
              danger={action === 'reject'}
              type="primary"
            >
              Confirm decision
            </Button>
          </div>
        </Form>
      </Modal>
    </div>
  );
}
