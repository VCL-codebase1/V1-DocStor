'use client';

import { useState } from 'react';
import { Form, Input, Modal, Radio, Upload } from 'antd';
import { InboxOutlined } from '@ant-design/icons';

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

export function UploadRevisionModal({
  open,
  submitting,
  onCancel,
  onSubmit,
}: UploadRevisionModalProps) {
  const [form] = Form.useForm<{ majorIncrement: boolean; revisionReason: string }>();
  const [file, setFile] = useState<File | null>(null);

  return (
    <Modal
      open={open}
      title="Create new revision"
      okText="Create revision"
      confirmLoading={submitting}
      maskClosable={false}
      keyboard={false}
      onCancel={() => {
        setFile(null);
        form.resetFields();
        onCancel();
      }}
      onOk={async () => {
        const values = await form.validateFields();
        await onSubmit({
          majorIncrement: values.majorIncrement,
          revisionReason: values.revisionReason.trim(),
          file,
        });
        setFile(null);
        form.resetFields();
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
        <Form.Item label="Attach updated file (optional)">
          <Upload.Dragger
            maxCount={1}
            multiple={false}
            beforeUpload={(selected) => {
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
