'use client';

import { useEffect } from 'react';
import { Alert, Form, Input, Modal, Select } from 'antd';
import type {
  DocumentCategoryItem,
  DocumentClassificationItem,
  DocumentDetailItem,
  UpdateDocumentInput,
} from '@v1-docstor/contracts';

interface EditMetadataModalProps {
  open: boolean;
  doc: DocumentDetailItem;
  categories: DocumentCategoryItem[];
  classifications: DocumentClassificationItem[];
  submitting: boolean;
  onCancel: () => void;
  onSubmit: (input: UpdateDocumentInput) => Promise<void>;
}

export function EditMetadataModal({
  open,
  doc,
  categories,
  classifications,
  submitting,
  onCancel,
  onSubmit,
}: EditMetadataModalProps) {
  const [form] = Form.useForm<UpdateDocumentInput>();
  const watchedClassId = Form.useWatch('classificationId', form);
  const targetCls = classifications.find((c) => c.id === watchedClassId);
  const isDowngrade = targetCls ? targetCls.securityRank < doc.classificationRank : false;

  useEffect(() => {
    if (open) {
      form.setFieldsValue({
        title: doc.title,
        description: doc.description ?? '',
        categoryId: doc.categoryId,
        classificationId: doc.classificationId,
        keywords: doc.keywords,
        classificationReason: '',
      });
    }
  }, [open, doc, form]);

  return (
    <Modal
      open={open}
      title="Edit document metadata"
      okText="Save changes"
      confirmLoading={submitting}
      mask={{ closable: false }}
      keyboard={false}
      onCancel={onCancel}
      onOk={async () => {
        const vals = await form.validateFields();
        await onSubmit({
          title: vals.title?.trim(),
          description: vals.description?.trim() ?? null,
          categoryId: vals.categoryId,
          classificationId: vals.classificationId,
          classificationReason: vals.classificationReason?.trim() || undefined,
          keywords: vals.keywords ?? [],
        });
      }}
    >
      <Form form={form} layout="vertical" className="mt-3">
        <Form.Item name="title" label="Title" rules={[{ required: true, min: 2 }]}>
          <Input maxLength={200} />
        </Form.Item>
        <Form.Item name="description" label="Description">
          <Input.TextArea rows={3} maxLength={2000} />
        </Form.Item>
        <Form.Item name="categoryId" label="Category" rules={[{ required: true }]}>
          <Select
            options={categories
              .filter((c) => c.status === 'active')
              .map((c) => ({ value: c.id, label: `${c.code} — ${c.name}` }))}
          />
        </Form.Item>
        {doc.capabilities.canManageClassification ? (
          <Form.Item name="classificationId" label="Classification">
            <Select
              options={classifications.map((c) => ({
                value: c.id,
                label: `${c.securityRank}. ${c.label}`,
              }))}
            />
          </Form.Item>
        ) : null}
        {isDowngrade ? (
          <>
            <Alert
              type="warning"
              showIcon
              className="mb-3"
              title="Fresh MFA required for classification downgrade"
              description="Downgrading confidentiality is audited and requires recent AAL2 verification."
            />
            <Form.Item
              name="classificationReason"
              label="Downgrade reason"
              rules={[{ required: true, min: 3, message: 'Provide a downgrade justification.' }]}
            >
              <Input.TextArea rows={2} maxLength={500} />
            </Form.Item>
          </>
        ) : null}
        <Form.Item name="keywords" label="Keywords">
          <Select mode="tags" tokenSeparators={[',']} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
