import type { DashboardSummary, DocumentRecord } from '@v1-docstor/contracts';

export interface DemoTenantOption {
  id: string;
  name: string;
}

export interface DemoCompanyOption {
  id: string;
  name: string;
  code: string;
}

export const DEMO_TENANTS: DemoTenantOption[] = [{ id: 'vcgl-group', name: 'VCGL Group (Demo)' }];

export const DEMO_COMPANIES: DemoCompanyOption[] = [
  { id: 'all', name: 'All Companies (Demo)', code: 'ALL' },
  { id: 'vcgl-holdings', name: 'VCGL Holdings Ltd', code: 'VHL' },
  { id: 'vcgl-eng', name: 'VCGL Engineering Services', code: 'VES' },
  { id: 'vcgl-log', name: 'VCGL Logistics & Supply', code: 'VLS' },
];

export const DEMO_DOCUMENTS: DocumentRecord[] = [
  {
    id: '10000000-0000-4000-8000-000000000001',
    reference: 'VHL-POL-001',
    title: 'Group Information Security & Access Control Policy',
    category: 'Policy',
    company: 'VCGL Holdings Ltd',
    department: 'Information Security',
    revision: 'Rev 2.1',
    classification: 'confidential',
    status: 'effective',
    lastUpdated: '2026-12-10T09:30:00.000Z',
  },
  {
    id: '10000000-0000-4000-8000-000000000002',
    reference: 'VHL-GOV-004',
    title: 'Enterprise Records Retention & Legal Hold Standard',
    category: 'Governance Standard',
    company: 'VCGL Holdings Ltd',
    department: 'Legal & Compliance',
    revision: 'Rev 1.4',
    classification: 'internal',
    status: 'effective',
    lastUpdated: '2026-12-08T14:15:00.000Z',
  },
  {
    id: '10000000-0000-4000-8000-000000000003',
    reference: 'VES-SOP-012',
    title: 'Controlled Engineering Drawing Issue & Revision Procedure',
    category: 'Standard Operating Procedure',
    company: 'VCGL Engineering Services',
    department: 'Document Control',
    revision: 'Rev 3.0',
    classification: 'internal',
    status: 'effective',
    lastUpdated: '2026-12-12T11:20:00.000Z',
  },
  {
    id: '10000000-0000-4000-8000-000000000004',
    reference: 'VES-HSE-007',
    title: 'Site Safety Inspection & Incident Reporting Work Instruction',
    category: 'Work Instruction',
    company: 'VCGL Engineering Services',
    department: 'HSE Operations',
    revision: 'Rev 1.2',
    classification: 'internal',
    status: 'in_review',
    lastUpdated: '2026-12-14T16:40:00.000Z',
  },
  {
    id: '10000000-0000-4000-8000-000000000005',
    reference: 'VLS-SOP-003',
    title: 'Customs Manifest Verification & Chain-of-Custody SOP',
    category: 'Standard Operating Procedure',
    company: 'VCGL Logistics & Supply',
    department: 'Fleet & Freight',
    revision: 'Rev 2.0',
    classification: 'confidential',
    status: 'effective',
    lastUpdated: '2026-12-05T08:05:00.000Z',
  },
  {
    id: '10000000-0000-4000-8000-000000000006',
    reference: 'VHL-FIN-019',
    title: 'Subsidiary Procurement Delegation of Authority Matrix',
    category: 'Policy',
    company: 'VCGL Holdings Ltd',
    department: 'Finance',
    revision: 'Rev 0.4',
    classification: 'restricted',
    status: 'draft',
    lastUpdated: '2026-12-15T10:12:00.000Z',
  },
  {
    id: '10000000-0000-4000-8000-000000000007',
    reference: 'VES-QA-015',
    title: 'ISO 9001 Quality Management System Audit Checklist',
    category: 'Form & Checklist',
    company: 'VCGL Engineering Services',
    department: 'Quality Assurance',
    revision: 'Rev 4.0',
    classification: 'internal',
    status: 'effective',
    lastUpdated: '2026-12-02T13:50:00.000Z',
  },
  {
    id: '10000000-0000-4000-8000-000000000008',
    reference: 'VLS-HSE-002',
    title: 'Hazardous Materials Warehouse Segregation Guideline',
    category: 'Governance Standard',
    company: 'VCGL Logistics & Supply',
    department: 'Warehouse Operations',
    revision: 'Rev 0.9',
    classification: 'confidential',
    status: 'draft',
    lastUpdated: '2026-12-15T17:00:00.000Z',
  },
  {
    id: '10000000-0000-4000-8000-000000000009',
    reference: 'VHL-HR-008',
    title: 'Employee Onboarding & Confidentiality Undertaking Template',
    category: 'Form & Checklist',
    company: 'VCGL Holdings Ltd',
    department: 'Human Resources',
    revision: 'Rev 1.1',
    classification: 'public',
    status: 'effective',
    lastUpdated: '2026-11-28T12:00:00.000Z',
  },
  {
    id: '10000000-0000-4000-8000-000000000010',
    reference: 'VLS-OPS-011',
    title: 'Legacy Vendor Onboarding Manual (2023 Edition)',
    category: 'Work Instruction',
    company: 'VCGL Logistics & Supply',
    department: 'Procurement',
    revision: 'Rev 1.0',
    classification: 'internal',
    status: 'archived',
    lastUpdated: '2026-10-19T15:30:00.000Z',
  },
];

export const DEMO_DASHBOARD_SUMMARY: DashboardSummary = {
  totalDocuments: DEMO_DOCUMENTS.length,
  draftDocuments: DEMO_DOCUMENTS.filter((doc) => doc.status === 'draft').length,
  effectiveDocuments: DEMO_DOCUMENTS.filter((doc) => doc.status === 'effective').length,
  companiesCount: 3,
  storageUsedMb: 428,
  storageQuotaMb: 5120,
  recentActivity: [
    {
      id: '20000000-0000-4000-8000-000000000001',
      documentReference: 'VLS-HSE-002',
      documentTitle: 'Hazardous Materials Warehouse Segregation Guideline',
      action: 'Draft metadata registered (Demo)',
      actorLabel: 'Compliance Lead (Demo)',
      company: 'VCGL Logistics & Supply',
      occurredAt: '2026-12-15T17:00:00.000Z',
    },
    {
      id: '20000000-0000-4000-8000-000000000002',
      documentReference: 'VHL-FIN-019',
      documentTitle: 'Subsidiary Procurement Delegation of Authority Matrix',
      action: 'Revision 0.4 saved as draft (Demo)',
      actorLabel: 'Group Controller (Demo)',
      company: 'VCGL Holdings Ltd',
      occurredAt: '2026-12-15T10:12:00.000Z',
    },
    {
      id: '20000000-0000-4000-8000-000000000003',
      documentReference: 'VES-HSE-007',
      documentTitle: 'Site Safety Inspection & Incident Reporting Work Instruction',
      action: 'Submitted for periodic review (Demo)',
      actorLabel: 'HSE Manager (Demo)',
      company: 'VCGL Engineering Services',
      occurredAt: '2026-12-14T16:40:00.000Z',
    },
    {
      id: '20000000-0000-4000-8000-000000000004',
      documentReference: 'VES-SOP-012',
      documentTitle: 'Controlled Engineering Drawing Issue & Revision Procedure',
      action: 'Marked effective (Demo)',
      actorLabel: 'Document Controller (Demo)',
      company: 'VCGL Engineering Services',
      occurredAt: '2026-12-12T11:20:00.000Z',
    },
  ],
  documentsByCategory: [
    { category: 'Policy', count: 2, percentage: 20 },
    { category: 'Governance Standard', count: 2, percentage: 20 },
    { category: 'Standard Operating Procedure', count: 2, percentage: 20 },
    { category: 'Work Instruction', count: 2, percentage: 20 },
    { category: 'Form & Checklist', count: 2, percentage: 20 },
  ],
};
