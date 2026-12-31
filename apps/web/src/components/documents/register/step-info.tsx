'use client';

import { Form, Input, Radio, Select } from 'antd';
import type { DocumentCategoryItem, DocumentMemberOption } from '@v1-docstor/contracts';

interface StepInfoProps {
  categories: DocumentCategoryItem[];
  members: DocumentMemberOption[];
  onCategoryChange?: (categoryId: string) => void;
}

export function StepInfo({ categories, members, onCategoryChange }: StepInfoProps) {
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
            onChange={onCategoryChange}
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
                label: m.jobTitle ? `${m.displayName} — ${m.jobTitle}` : m.displayName,
              }))}
          />
        </Form.Item>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Form.Item
          name="documentType"
          label="Document type"
          rules={[{ required: true }]}
          extra="Controlled documents require formal approval before becoming effective. General documents become effective automatically once scanned clean."
        >
          <Radio.Group>
            <Radio.Button value="controlled">
              Controlled (v0.1 Draft · Requires approval)
            </Radio.Button>
            <Radio.Button value="general">
              General (v1.0 · Auto-effective once scanned)
            </Radio.Button>
          </Radio.Group>
        </Form.Item>

        <Form.Item name="keywords" label="Keywords (optional)">
          <Select mode="tags" tokenSeparators={[',']} placeholder="Add search keywords" />
        </Form.Item>
      </div>
    </div>
  );
}
