'use client';

import { useState } from 'react';
import Link from 'next/link';
import { App, Button, Card, Form, Modal, Result, Steps } from 'antd';
import type {
  DocumentDetailItem,
  DocumentOwnershipScope,
  UploadSessionStatusResponse,
} from '@v1-docstor/contracts';
type IsoDateLike = { toISOString(): string };
import { DocumentSubnav } from '@/components/documents/shared/document-subnav';
import { ProcessingStatusBadge } from '@/components/documents/shared/document-badges';
import { PageHeader } from '@/components/shared/page-header';
import {
  useDocumentCategories,
  useDocumentClassifications,
  useDocumentNumbering,
} from '@/hooks/documents/use-document-config';
import { useRegisterDocumentWithUpload } from '@/hooks/documents/use-documents';
import { useLibraries, useLibraryFolders } from '@/hooks/documents/use-libraries-folders';
import {
  useDocLookupBranches,
  useDocLookupCompanies,
  useDocLookupDepartments,
  useDocLookupMembers,
} from '@/hooks/documents/use-document-lookups';
import { StepFile } from './step-file';
import { StepLocation } from './step-location';
import { StepInfo } from './step-info';
import { StepClassification } from './step-classification';
import { StepReview } from './step-review';

interface RegisterFormValues {
  ownershipScope: DocumentOwnershipScope;
  companyId?: string;
  departmentId?: string;
  branchId?: string;
  libraryId: string;
  folderId?: string;
  title: string;
  description?: string;
  categoryId: string;
  documentType: 'controlled' | 'general';
  ownerMembershipId: string;
  keywords?: string[];
  classificationId: string;
  legacyReference?: string;
  reviewDate?: IsoDateLike;
  expiryDate?: IsoDateLike;
  revisionReason: string;
}

const STEP_FIELDS: Record<number, (keyof RegisterFormValues)[]> = {
  0: [],
  1: ['ownershipScope', 'companyId', 'libraryId'],
  2: ['title', 'categoryId', 'ownerMembershipId', 'documentType'],
  3: ['classificationId', 'revisionReason'],
  4: [],
};

export function DocumentRegistrationView() {
  const { message } = App.useApp();
  const [form] = Form.useForm<RegisterFormValues>();
  const [step, setStep] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [ownershipScope, setOwnershipScope] = useState<DocumentOwnershipScope>('tenant');
  const [selectedCompanyId, setSelectedCompanyId] = useState<string | undefined>();
  const [selectedLibraryId, setSelectedLibraryId] = useState<string | undefined>();
  const [outcome, setOutcome] = useState<{
    doc: DocumentDetailItem;
    uploadStatus: UploadSessionStatusResponse | null;
  } | null>(null);

  const librariesQ = useLibraries({ pageSize: 100 });
  const foldersQ = useLibraryFolders(selectedLibraryId);
  const categoriesQ = useDocumentCategories(false);
  const classificationsQ = useDocumentClassifications();
  const numberingQ = useDocumentNumbering();
  const companiesQ = useDocLookupCompanies();
  const deptsQ = useDocLookupDepartments();
  const branchesQ = useDocLookupBranches();
  const membersQ = useDocLookupMembers();
  const registerMut = useRegisterDocumentWithUpload();

  const values = form.getFieldsValue(true) as Partial<RegisterFormValues>;
  const libraryName = librariesQ.data?.items.find((l) => l.id === values.libraryId)?.name ?? '';
  const folderName = foldersQ.data?.find((f) => f.id === values.folderId)?.name ?? '';
  const categoryName = categoriesQ.data?.find((c) => c.id === values.categoryId)?.name ?? '';
  const classificationLabel =
    classificationsQ.data?.find((c) => c.id === values.classificationId)?.label ?? '';
  const ownerName =
    membersQ.data?.items.find((m) => m.id === values.ownerMembershipId)?.displayName ?? '';

  const handleSubmit = async () => {
    try {
      const all = await form.validateFields();
      const result = await registerMut.mutateAsync({
        file,
        input: {
          ownershipScope: all.ownershipScope,
          companyId: all.ownershipScope === 'company' ? (all.companyId ?? null) : null,
          departmentId: all.departmentId ?? null,
          branchId: all.ownershipScope === 'company' ? (all.branchId ?? null) : null,
          libraryId: all.libraryId,
          folderId: all.folderId ?? null,
          categoryId: all.categoryId,
          classificationId: all.classificationId,
          ownerMembershipId: all.ownerMembershipId,
          title: all.title,
          description: all.description || undefined,
          documentType: all.documentType,
          keywords: all.keywords ?? [],
          legacyReference: all.legacyReference || undefined,
          reviewDate: all.reviewDate ? all.reviewDate.toISOString() : null,
          expiryDate: all.expiryDate ? all.expiryDate.toISOString() : null,
          revisionReason: all.revisionReason || 'Initial document registration',
        },
      });
      setOutcome(result);
    } catch (err) {
      message.error((err as Error).message || 'Registration failed.');
    }
  };

  return (
    <div className="pb-12">
      <PageHeader
        title="Register Document"
        description="Register a controlled or general document with atomic reference numbering."
      />
      <DocumentSubnav />

      <Card className="border-[#E8E4DD]">
        <Steps
          current={step}
          size="small"
          className="mb-6"
          items={[
            { title: 'File' },
            { title: 'Location' },
            { title: 'Information' },
            { title: 'Classification' },
            { title: 'Review & Submit' },
          ]}
        />

        <Form
          form={form}
          layout="vertical"
          initialValues={{
            ownershipScope: 'tenant',
            documentType: 'controlled',
            revisionReason: 'Initial document registration',
          }}
        >
          <div className={step === 0 ? '' : 'hidden'}>
            <StepFile file={file} onSelectFile={setFile} />
          </div>
          <div className={step === 1 ? '' : 'hidden'}>
            <StepLocation
              ownershipScope={ownershipScope}
              companyId={selectedCompanyId}
              companies={companiesQ.data?.items ?? []}
              departments={deptsQ.data?.items ?? []}
              branches={branchesQ.data?.items ?? []}
              libraries={librariesQ.data?.items ?? []}
              folders={foldersQ.data ?? []}
              onOwnershipChange={(s) => {
                setOwnershipScope(s);
                setSelectedCompanyId(undefined);
                setSelectedLibraryId(undefined);
                form.setFieldsValue({
                  companyId: undefined,
                  departmentId: undefined,
                  branchId: undefined,
                  libraryId: undefined,
                  folderId: undefined,
                });
              }}
              onCompanyChange={(cid) => {
                setSelectedCompanyId(cid);
                setSelectedLibraryId(undefined);
                form.setFieldsValue({
                  departmentId: undefined,
                  branchId: undefined,
                  libraryId: undefined,
                  folderId: undefined,
                });
              }}
              onLibraryChange={(lid) => {
                setSelectedLibraryId(lid);
                form.setFieldsValue({ folderId: undefined });
              }}
            />
          </div>
          <div className={step === 2 ? '' : 'hidden'}>
            <StepInfo
              categories={categoriesQ.data ?? []}
              members={membersQ.data?.items ?? []}
              onCategoryChange={(categoryId) => {
                const matched = (categoriesQ.data ?? []).find((c) => c.id === categoryId);
                if (matched) {
                  form.setFieldValue('documentType', matched.defaultDocumentType);
                }
              }}
            />
          </div>
          <div className={step === 3 ? '' : 'hidden'}>
            <StepClassification
              classifications={classificationsQ.data ?? []}
              numbering={numberingQ.data}
            />
          </div>
          <div className={step === 4 ? '' : 'hidden'}>
            <StepReview
              file={file}
              summary={{
                ownershipScope,
                libraryName,
                folderName,
                title: values.title ?? '',
                categoryName,
                documentType: values.documentType ?? 'controlled',
                classificationLabel,
                ownerName,
              }}
            />
          </div>
        </Form>

        <div className="mt-6 flex items-center justify-between border-t border-[#E8E4DD] pt-4">
          <Button
            disabled={step === 0 || registerMut.isPending}
            onClick={() => setStep((s) => s - 1)}
          >
            Back
          </Button>
          {step < 4 ? (
            <Button
              type="primary"
              onClick={async () => {
                await form.validateFields(STEP_FIELDS[step]);
                setStep((s) => s + 1);
              }}
            >
              Continue
            </Button>
          ) : (
            <Button type="primary" loading={registerMut.isPending} onClick={handleSubmit}>
              Register document
            </Button>
          )}
        </div>
      </Card>

      <Modal
        open={Boolean(outcome)}
        title="Document Registration Outcome"
        footer={[
          <Link key="open" href={`/documents/${outcome?.doc.id ?? ''}`}>
            <Button type="primary">Open document</Button>
          </Link>,
          <Link key="lib" href="/documents">
            <Button>Back to Library</Button>
          </Link>,
        ]}
        closable={false}
        mask={{ closable: false }}
        keyboard={false}
      >
        {outcome ? (
          <Result
            status={outcome.uploadStatus?.processingStatus === 'failed' ? 'warning' : 'success'}
            title={`Registered as ${outcome.doc.reference}`}
            subTitle={
              <div className="space-y-2 text-[13px]">
                <div>
                  Document saved in{' '}
                  <strong>
                    {outcome.doc.documentType === 'general' &&
                    outcome.uploadStatus?.processingStatus === 'available'
                      ? 'effective'
                      : outcome.doc.lifecycleStatus}
                  </strong>{' '}
                  status.
                </div>
                {outcome.uploadStatus ? (
                  <div>
                    File processing status:{' '}
                    <ProcessingStatusBadge status={outcome.uploadStatus.processingStatus} />
                    <div className="mt-1 text-[12px] text-[#5F5F5F]">
                      {outcome.uploadStatus.scanMessage}
                    </div>
                  </div>
                ) : (
                  <div>No file was attached during initial registration.</div>
                )}
              </div>
            }
          />
        ) : null}
      </Modal>
    </div>
  );
}
