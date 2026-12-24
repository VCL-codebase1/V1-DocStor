'use client';

import { Alert, DatePicker, Form, Input, Select } from 'antd';
import type {
  DocumentClassificationItem,
  DocumentNumberingConfigItem,
} from '@v1-docstor/contracts';

interface StepClassificationProps {
  classifications: DocumentClassificationItem[];
  numbering?: DocumentNumberingConfigItem;
}

export function StepClassification({ classifications, numbering }: StepClassificationProps) {
  return (
    <div className="space-y-3">
      <Form.Item
        name="classificationId"
        label="Confidentiality classification"
        rules={[{ required: true, message: 'Select a confidentiality classification.' }]}
      >
        <Select
          placeholder="Select classification"
          options={classifications.map((c) => ({
            value: c.id,
            label: `${c.securityRank}. ${c.label}`,
          }))}
        />
      </Form.Item>

      <Alert
        type="info"
        showIcon
        title="Automatic reference allocation"
        description={`References are generated atomically using tenant configuration (example: ${numbering?.exampleReference ?? 'DOC-SOP-0001'}).`}
      />

      {numbering?.allowManualLegacyReference ? (
        <Form.Item name="legacyReference" label="Legacy reference override (optional)">
          <Input maxLength={80} placeholder="Leave blank to auto-generate" />
        </Form.Item>
      ) : null}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Form.Item name="reviewDate" label="Next review date (optional)">
          <DatePicker className="w-full" />
        </Form.Item>
        <Form.Item name="expiryDate" label="Expiry date (optional)">
          <DatePicker className="w-full" />
        </Form.Item>
      </div>

      <Form.Item name="revisionReason" label="Initial revision note" rules={[{ required: true }]}>
        <Input maxLength={500} placeholder="Initial document registration" />
      </Form.Item>
    </div>
  );
}
