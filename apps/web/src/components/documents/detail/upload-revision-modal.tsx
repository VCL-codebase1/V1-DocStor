'use client';

import { useState } from 'react';
import { Form, Input, message, Modal, Radio, Upload } from 'antd';
import { InboxOutlined } from '@ant-design/icons';
import { formatBytesCompact } from '@/components/tenant/shared/tenant-badges';
import { webEnv } from '@/config/env';

interface UploadRevisionModalProps {
  open: boolean;
  submitting: boolean;
  onCancel: () => void;
  onSubmit: (args: {
    majorIncrement: boolean;
    revisionReason: string;
    file: File | null;
  }) => Promise<void>;
}

export function UploadRevisionModal(props: UploadRevisionModalProps) {
  if (!props.open) return null;
  return <UploadRevisionModalContent {...props} />;
}

function UploadRevisionModalContent({
  open,
  submitting,
  onCancel,
  onSubmit,
}: UploadRevisionModalProps) {
  const [form] = Form.useForm<{ majorIncrement: boolean; revisionReason: string }>();
  const [file, setFile] = useState<File | null>(null);
  const maxBytes = webEnv.NEXT_PUBLIC_MAX_UPLOAD_FILE_BYTES;
  const maxLabel = formatBytesCompact(String(maxBytes));

  return (
    <Modal
      open={open}
      title="Create new revision"
      okText="Create revision"
      confirmLoading={submitting}
      mask={{ closable: false }}
      closable={!submitting}
      cancelButtonProps={{ disabled: submitting }}
      keyboard={false}
      onCancel={onCancel}
      afterClose={() => {
        setFile(null);
        form.resetFields();
      }}
      onOk={async () => {
        const values = await form.validateFields();
        await onSubmit({
          majorIncrement: values.majorIncrement,
          revisionReason: values.revisionReason.trim(),
          file,
        });
      }}
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{ majorIncrement: false }}
        className="mt-3"
      >
        <Form.Item name="majorIncrement" label="Revision increment">
          <Radio.Group>
            <Radio.Button value={false}>Minor revision (+0.1)</Radio.Button>
            <Radio.Button value={true}>Major revision (+1.0)</Radio.Button>
          </Radio.Group>
        </Form.Item>
        <Form.Item
          name="revisionReason"
          label="Revision reason"
          rules={[{ required: true, min: 3, message: 'Describe what changed.' }]}
        >
          <Input.TextArea rows={3} maxLength={500} placeholder="Summary of revision changes" />
        </Form.Item>
        <Form.Item label={`Attach updated file (optional, max ${maxLabel})`}>
          <Upload.Dragger
            maxCount={1}
            multiple={false}
            beforeUpload={(selected) => {
              if (selected.size > maxBytes) {
                message.error(
                  `"${selected.name}" (${formatBytesCompact(String(selected.size))}) exceeds the active ${maxLabel} upload limit.`,
                );
                return Upload.LIST_IGNORE;
              }
              setFile(selected);
              return false;
            }}
            onRemove={() => setFile(null)}
            fileList={file ? [{ uid: 'rev', name: file.name, status: 'done' }] : []}
          >
            <p className="ant-upload-drag-icon">
              <InboxOutlined />
            </p>
            <p className="ant-upload-text">Drop revision file here</p>
          </Upload.Dragger>
        </Form.Item>
      </Form>
    </Modal>
  );
}
