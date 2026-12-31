'use client';

import { useEffect, useMemo } from 'react';
import { Form, Input, Modal, Radio, Select } from 'antd';
import type {
  CompanySummaryItem,
  CreateDepartmentInput,
  DepartmentSummaryItem,
} from '@v1-docstor/contracts';
import { useParentDepartmentCandidates } from '@/hooks/tenant/use-departments';
import {
  buildDepartmentCompanyOptions,
  buildDepartmentInitialValues,
  buildParentDepartmentOptions,
} from '@/lib/department-options';

interface CreateDepartmentModalProps {
  open: boolean;
  editing: DepartmentSummaryItem | null;
  companies: CompanySummaryItem[];
  confirmLoading: boolean;
  onCancel: () => void;
  onSubmit: (values: CreateDepartmentInput) => void;
}

export function CreateDepartmentModal(props: CreateDepartmentModalProps) {
  if (!props.open) return null;
  return <CreateDepartmentModalContent {...props} />;
}

function CreateDepartmentModalContent({
  open,
  editing,
  companies,
  confirmLoading,
  onCancel,
  onSubmit,
}: CreateDepartmentModalProps) {
  const [form] = Form.useForm<CreateDepartmentInput>();
  const watchedScope = Form.useWatch('scope', form);
  const watchedCompanyId = Form.useWatch('companyId', form);
  const watchedCoverage = Form.useWatch('coverage', form);

  const effectiveScope = watchedScope ?? editing?.scope ?? 'company';
  const group = effectiveScope === 'group';
  const effectiveCompanyId = group ? null : (watchedCompanyId ?? editing?.companyId ?? undefined);
  const effectiveCoverage = watchedCoverage ?? editing?.coverage ?? undefined;

  useEffect(() => {
    if (!open) return;
    form.resetFields();
    form.setFieldsValue(buildDepartmentInitialValues(editing));
  }, [open, editing, form]);

  const parentCandidatesQuery = useParentDepartmentCandidates(effectiveCompanyId, open);
  const companyOptions = useMemo(
    () => buildDepartmentCompanyOptions(companies, editing),
    [companies, editing],
  );
  const parentOptions = useMemo(
    () => buildParentDepartmentOptions(parentCandidatesQuery.data?.items, editing),
    [parentCandidatesQuery.data?.items, editing],
  );

  const handleClose = () => {
    form.resetFields();
    onCancel();
  };

  return (
    <Modal
      open={open}
      title={editing ? 'Edit department' : 'Create department'}
      okText={editing ? 'Save changes' : 'Create department'}
      mask={{ closable: false }}
      keyboard={false}
      destroyOnHidden
      onCancel={handleClose}
      onOk={() => form.submit()}
      confirmLoading={confirmLoading}
      closable={!confirmLoading}
      cancelButtonProps={{ disabled: confirmLoading }}
    >
      <Form
        form={form}
        layout="vertical"
        onFinish={(values) => {
          const isGroup = (values.scope ?? effectiveScope) === 'group';
          onSubmit({
            ...values,
            scope: isGroup ? 'group' : 'company',
            companyId: isGroup ? null : values.companyId,
            coverage: isGroup ? values.coverage : undefined,
            coveredCompanyIds:
              isGroup && values.coverage === 'selected' ? values.coveredCompanyIds : undefined,
          });
        }}
      >
        <Form.Item name="scope" label="Department scope">
          <Radio.Group
            disabled={!!editing}
            onChange={() =>
              form.setFieldsValue({
                parentDepartmentId: undefined,
                companyId: undefined,
                coveredCompanyIds: undefined,
                coverage: undefined,
              })
            }
          >
            <Radio.Button value="company">Company</Radio.Button>
            <Radio.Button value="group">Group</Radio.Button>
          </Radio.Group>
        </Form.Item>
        {group ? (
          <>
            <Form.Item
              name="coverage"
              label="Companies covered"
              rules={[{ required: true }]}
              extra="Coverage defines which companies this department serves. Document permissions are assigned separately."
            >
              <Radio.Group
                onChange={(e) => {
                  if (e.target.value !== 'selected') {
                    form.setFieldValue('coveredCompanyIds', undefined);
                  }
                }}
                options={[
                  { value: 'all', label: 'All current and future companies' },
                  { value: 'selected', label: 'Selected companies' },
                ]}
              />
            </Form.Item>
            {effectiveCoverage === 'selected' && (
              <Form.Item
                name="coveredCompanyIds"
                label="Select companies"
                rules={[
                  {
                    required: true,
                    type: 'array',
                    min: 1,
                    message: 'Select at least one company.',
                  },
                ]}
              >
                <Select
                  mode="multiple"
                  showSearch={{ optionFilterProp: 'label' }}
                  options={companyOptions}
                  placeholder="Choose companies"
                />
              </Form.Item>
            )}
          </>
        ) : (
          <Form.Item name="companyId" label="Company" rules={[{ required: true }]}>
            <Select
              disabled={!!editing}
              onChange={() => form.setFieldValue('parentDepartmentId', undefined)}
              placeholder="Select company"
              options={companyOptions}
            />
          </Form.Item>
        )}
        <Form.Item name="name" label="Department name" rules={[{ required: true }]}>
          <Input placeholder="e.g. Finance" />
        </Form.Item>
        <Form.Item name="code" label="Department code" rules={[{ required: true }]}>
          <Input placeholder="e.g. FIN" />
        </Form.Item>
        <Form.Item name="parentDepartmentId" label="Parent department (optional)">
          <Select
            allowClear
            disabled={!group && !effectiveCompanyId}
            placeholder="Top-level department"
            options={parentOptions}
          />
        </Form.Item>
        <Form.Item name="description" label="Description (optional)">
          <Input.TextArea rows={2} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
