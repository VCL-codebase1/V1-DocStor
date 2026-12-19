'use client';

import { Form, Input, Radio, Select } from 'antd';
import type { DocumentCategoryItem, TenantMembershipSummaryItem } from '@v1-docstor/contracts';

interface StepInfoProps {
  categories: DocumentCategoryItem[];
  members: TenantMembershipSummaryItem[];
}

export function StepInfo({ categories, members }: StepInfoProps) {
  return (
    <div className="space-y-3">
      <Form.Item
        name="title"
        label="Document title"
        rules={[{ required: true, min: 2, message: 'Enter a document title.' }]}
      >
        <Input maxLength={200} placeholder="e.g. Information Security Policy" />
      </Form.Item>

      <Form.Item name="description" label="Description (optional)">
        <Input.TextArea rows={3} maxLength={2000} placeholder="Summary of scope and purpose" />
      </Form.Item>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Form.Item
          name="categoryId"
          label="Category"
          rules={[{ required: true, message: 'Select a category.' }]}
        >
          <Select
            showSearch
            optionFilterProp="label"
            placeholder="Select category"
            options={categories
              .filter((c) => c.status === 'active')
              .map((c) => ({ value: c.id, label: `${c.code} — ${c.name}` }))}
          />
        </Form.Item>

        <Form.Item
          name="ownerMembershipId"
          label="Accountable owner"
          rules={[{ required: true, message: 'Select an active member as owner.' }]}
        >
          <Select
            showSearch
            optionFilterProp="label"
            placeholder="Select accountable member"
            options={members
              .filter((m) => m.status === 'active')
              .map((m) => ({
                value: m.id,
                label: m.email ? `${m.displayName} (${m.email})` : m.displayName,
              }))}
          />
        </Form.Item>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Form.Item name="documentType" label="Document type" rules={[{ required: true }]}>
          <Radio.Group>
            <Radio.Button value="controlled">Controlled (starts v0.1 Draft)</Radio.Button>
            <Radio.Button value="general">General (starts v1.0 Draft)</Radio.Button>
          </Radio.Group>
        </Form.Item>

        <Form.Item name="keywords" label="Keywords (optional)">
          <Select mode="tags" tokenSeparators={[',']} placeholder="Add search keywords" />
        </Form.Item>
      </div>
    </div>
  );
}
