'use client';

import { useEffect } from 'react';
import { App, Alert, Button, Card, Form, Input, InputNumber, Select, Switch } from 'antd';
import type { NumberingSequenceScope } from '@v1-docstor/contracts';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState, LoadingState } from '@/components/shared/state-feedback';
import { AdministrationTabs } from '@/components/tenant/shared/tenant-section-tabs';
import {
  useDocumentNumbering,
  useUpdateDocumentNumbering,
} from '@/hooks/documents/use-document-config';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';

export function DocumentNumberingView() {
  const { message } = App.useApp();
  const { hasPermission } = useTenantApi();
  const [form] = Form.useForm<{
    patternTemplate: string;
    tenantPrefix: string;
    includeDepartmentComponent: boolean;
    sequenceLength: number;
    sequenceScope: NumberingSequenceScope;
    allowManualLegacyReference: boolean;
  }>();
  const q = useDocumentNumbering();
  const mut = useUpdateDocumentNumbering();
  const canManage = hasPermission('document_numbering:manage');

  useEffect(() => {
    if (q.data) {
      form.setFieldsValue({
        patternTemplate: q.data.patternTemplate,
        tenantPrefix: q.data.tenantPrefix,
        includeDepartmentComponent: q.data.includeDepartmentComponent,
        sequenceLength: q.data.sequenceLength,
        sequenceScope: q.data.sequenceScope,
        allowManualLegacyReference: q.data.allowManualLegacyReference,
      });
    }
  }, [q.data, form]);

  return (
    <div className="space-y-2 pb-10">
      <PageHeader
        title="Document Numbering"
        description="Configure atomic tenant-unique document reference generation."
      />
      <AdministrationTabs />

      {q.isLoading ? (
        <LoadingState rows={5} />
      ) : q.isError || !q.data ? (
        <ErrorState onRetry={() => void q.refetch()} />
      ) : (
        <Card className="max-w-2xl border-[#E8E4DD]">
          <Alert
            type="info"
            showIcon
            className="mb-4"
            title={`Current sample reference: ${q.data.exampleReference}`}
            description="Changes apply only to newly registered documents. Existing document references are never rewritten."
          />

          <Form
            form={form}
            layout="vertical"
            disabled={!canManage}
            onFinish={async (vals) => {
              try {
                await mut.mutateAsync(vals);
                message.success('Document numbering configuration updated.');
              } catch (err) {
                message.error((err as Error).message);
              }
            }}
          >
            <Form.Item
              name="patternTemplate"
              label="Pattern template"
              rules={[{ required: true, message: 'Must include {SEQUENCE}.' }]}
            >
              <Input placeholder="{PREFIX}-{DEPARTMENT}-{CATEGORY}-{SEQUENCE}" />
            </Form.Item>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Form.Item name="tenantPrefix" label="Tenant prefix" rules={[{ required: true }]}>
                <Input maxLength={12} />
              </Form.Item>
              <Form.Item name="sequenceLength" label="Sequence padding length">
                <InputNumber min={3} max={8} className="w-full" />
              </Form.Item>
            </div>
            <Form.Item name="sequenceScope" label="Sequence counter scope">
              <Select
                options={[
                  { value: 'tenant', label: 'Tenant-wide single counter' },
                  { value: 'company', label: 'Per company' },
                  { value: 'company_category', label: 'Per company and category' },
                ]}
              />
            </Form.Item>
            <Form.Item
              name="includeDepartmentComponent"
              label="Include department code when available"
              valuePropName="checked"
            >
              <Switch />
            </Form.Item>
            <Form.Item
              name="allowManualLegacyReference"
              label="Allow authorised manual legacy references"
              valuePropName="checked"
            >
              <Switch />
            </Form.Item>
            {canManage ? (
              <Button type="primary" htmlType="submit" loading={mut.isPending}>
                Save numbering policy
              </Button>
            ) : null}
          </Form>
        </Card>
      )}
    </div>
  );
}
