import type {
  AttentionItem,
  CompanyDistributionItem,
  CompanyOption,
  LibraryDocument,
  LibraryFolder,
  LifecycleSegment,
  LifecycleStatus,
  MasterDashboardData,
  RecentActivityItem,
  SignInPreviewCardData,
  StorageSummary,
  UserProfileView,
  WorkspaceOption,
} from '@/types/presentation';

export const DEMO_WORKSPACES: WorkspaceOption[] = [
  {
    id: 'ws-demo-1',
    name: 'Meridian Holdings (Demo)',
    initials: 'MH',
    scopeLabel: 'All companies',
  },
];

export const DEMO_COMPANIES: CompanyOption[] = [
  { id: 'all', name: 'All companies', code: 'ALL' },
  { id: 'comp-1', name: 'Meridian Holdings', code: 'MHL' },
  { id: 'comp-2', name: 'Apex Engineering', code: 'AEN' },
  { id: 'comp-3', name: 'Northstar Analytical', code: 'NSA' },
  { id: 'comp-4', name: 'Crestline Logistics', code: 'CLL' },
];

export const DEMO_USER_PROFILE: UserProfileView = {
  displayName: 'Workspace Admin (Demo)',
  initials: 'WA',
  accessScopeLabel: 'Demo Preview · Auth Pending',
  isDemo: true,
};

export const DEMO_STORAGE_SUMMARY: StorageSummary = {
  usedGb: 42.8,
  quotaGb: 250,
  isDemo: true,
};

export const DEMO_FOLDERS: LibraryFolder[] = [
  {
    id: 'folder-policies',
    parentId: null,
    name: 'Corporate Policies',
    fileCount: 4,
    sizeLabel: '18.4 MB',
  },
  {
    id: 'folder-agreements',
    parentId: null,
    name: 'Governance & Legal',
    fileCount: 3,
    sizeLabel: '24.1 MB',
  },
  {
    id: 'folder-hr',
    parentId: null,
    name: 'People & Compliance',
    fileCount: 2,
    sizeLabel: '9.6 MB',
  },
  {
    id: 'folder-ops',
    parentId: null,
    name: 'Operations & QA',
    fileCount: 3,
    sizeLabel: '31.2 MB',
  },
  {
    id: 'folder-policies-sec',
    parentId: 'folder-policies',
    name: 'Information Security',
    fileCount: 2,
    sizeLabel: '6.2 MB',
  },
];

export const DEMO_DOCUMENTS: LibraryDocument[] = [
  {
    id: 'doc-01',
    folderId: 'folder-policies',
    reference: 'MHL-POL-0001',
    title: 'Group Information Security Policy',
    fileName: 'Group Information Security Policy.pdf',
    fileKind: 'pdf',
    companyId: 'comp-1',
    companyName: 'Meridian Holdings',
    department: 'Information Security',
    category: 'Policy',
    ownerName: 'A. Mensah (Demo)',
    revision: 'Rev. 2.0',
    status: 'effective',
    classification: 'internal',
    lastModifiedIso: '2026-12-16',
    lastModifiedLabel: '16 Dec 2026',
  },
  {
    id: 'doc-02',
    folderId: 'folder-agreements',
    reference: 'MHL-LGL-0012',
    title: 'Master Vendor Compliance Schedule',
    fileName: 'Master Vendor Compliance Schedule.docx',
    fileKind: 'docx',
    companyId: 'comp-1',
    companyName: 'Meridian Holdings',
    department: 'Legal & Compliance',
    category: 'Governance Standard',
    ownerName: 'E. Okafor (Demo)',
    revision: 'Rev. 1.0',
    status: 'pending_approval',
    classification: 'confidential',
    lastModifiedIso: '2026-12-15',
    lastModifiedLabel: '15 Dec 2026',
  },
  {
    id: 'doc-03',
    folderId: 'folder-agreements',
    reference: 'MHL-FIN-0024',
    title: 'Quarterly Governance Audit Summary',
    fileName: 'Quarterly Governance Audit Summary.xlsx',
    fileKind: 'xlsx',
    companyId: 'comp-1',
    companyName: 'Meridian Holdings',
    department: 'Finance',
    category: 'Compliance Record',
    ownerName: 'D. Boateng (Demo)',
    revision: 'Rev. 1.2',
    status: 'approved',
    classification: 'confidential',
    lastModifiedIso: '2026-12-14',
    lastModifiedLabel: '14 Dec 2026',
  },
  {
    id: 'doc-04',
    folderId: 'folder-ops',
    reference: 'NSA-QA-0003',
    title: 'Laboratory Quality Control Manual',
    fileName: 'Laboratory Quality Control Manual.pdf',
    fileKind: 'pdf',
    companyId: 'comp-3',
    companyName: 'Northstar Analytical',
    department: 'Quality Assurance',
    category: 'Standard Operating Procedure',
    ownerName: 'J. Lawson (Demo)',
    revision: 'Rev. 3.0',
    status: 'effective',
    classification: 'restricted',
    lastModifiedIso: '2026-12-12',
    lastModifiedLabel: '12 Dec 2026',
  },
  {
    id: 'doc-05',
    folderId: 'folder-ops',
    reference: 'AEN-ENG-0008',
    title: 'Site Engineering Drawing Control Plan',
    fileName: 'Site Engineering Drawing Control Plan.docx',
    fileKind: 'docx',
    companyId: 'comp-2',
    companyName: 'Apex Engineering',
    department: 'Document Control',
    category: 'Work Instruction',
    ownerName: 'M. Okonkwo (Demo)',
    revision: 'Rev. 0.1',
    status: 'draft',
    classification: 'internal',
    lastModifiedIso: '2026-12-10',
    lastModifiedLabel: '10 Dec 2026',
  },
  {
    id: 'doc-06',
    folderId: 'folder-policies',
    reference: 'CLL-ADM-0002',
    title: 'Fleet Hazardous Transport Operating Licence',
    fileName: 'Fleet Hazardous Transport Operating Licence.pdf',
    fileKind: 'pdf',
    companyId: 'comp-4',
    companyName: 'Crestline Logistics',
    department: 'Fleet Operations',
    category: 'Compliance Record',
    ownerName: 'R. Patel (Demo)',
    revision: 'Rev. 1.0',
    status: 'expired',
    classification: 'restricted',
    lastModifiedIso: '2026-12-08',
    lastModifiedLabel: '08 Dec 2026',
  },
  {
    id: 'doc-07',
    folderId: 'folder-hr',
    reference: 'MHL-HR-0009',
    title: 'Employee Confidentiality Undertaking',
    fileName: 'Employee Confidentiality Undertaking.pdf',
    fileKind: 'pdf',
    companyId: 'comp-1',
    companyName: 'Meridian Holdings',
    department: 'Human Resources',
    category: 'Form & Checklist',
    ownerName: 'S. Bello (Demo)',
    revision: 'Rev. 1.4',
    status: 'effective',
    classification: 'public',
    lastModifiedIso: '2026-12-06',
    lastModifiedLabel: '06 Dec 2026',
  },
  {
    id: 'doc-08',
    folderId: 'folder-ops',
    reference: 'AEN-HSE-0014',
    title: 'Field Calibration & Inspection Checklist',
    fileName: 'Field Calibration Checklist.xlsx',
    fileKind: 'xlsx',
    companyId: 'comp-2',
    companyName: 'Apex Engineering',
    department: 'HSE Operations',
    category: 'Form & Checklist',
    ownerName: 'M. Okonkwo (Demo)',
    revision: 'Rev. 2.1',
    status: 'effective',
    classification: 'internal',
    lastModifiedIso: '2026-12-04',
    lastModifiedLabel: '04 Dec 2026',
  },
  {
    id: 'doc-09',
    folderId: 'folder-policies-sec',
    reference: 'NSA-SEC-0005',
    title: 'Data Classification & Handling Standard',
    fileName: 'Data Classification Standard.pdf',
    fileKind: 'pdf',
    companyId: 'comp-3',
    companyName: 'Northstar Analytical',
    department: 'Information Security',
    category: 'Governance Standard',
    ownerName: 'A. Mensah (Demo)',
    revision: 'Rev. 1.3',
    status: 'effective',
    classification: 'internal',
    lastModifiedIso: '2026-12-03',
    lastModifiedLabel: '03 Dec 2026',
  },
  {
    id: 'doc-10',
    folderId: 'folder-agreements',
    reference: 'CLL-OPS-0011',
    title: 'Legacy Carrier Onboarding Guide',
    fileName: 'Legacy Carrier Onboarding Guide.docx',
    fileKind: 'docx',
    companyId: 'comp-4',
    companyName: 'Crestline Logistics',
    department: 'Procurement',
    category: 'Work Instruction',
    ownerName: 'R. Patel (Demo)',
    revision: 'Rev. 1.0',
    status: 'archived',
    classification: 'internal',
    lastModifiedIso: '2026-10-19',
    lastModifiedLabel: '19 Oct 2026',
  },
  {
    id: 'doc-11',
    folderId: 'folder-hr',
    reference: 'AEN-HR-0004',
    title: 'Contractor Site Induction SOP',
    fileName: 'Contractor Site Induction SOP.pdf',
    fileKind: 'pdf',
    companyId: 'comp-2',
    companyName: 'Apex Engineering',
    department: 'Human Resources',
    category: 'Standard Operating Procedure',
    ownerName: 'S. Bello (Demo)',
    revision: 'Rev. 1.1',
    status: 'approved',
    classification: 'internal',
    lastModifiedIso: '2026-12-01',
    lastModifiedLabel: '01 Dec 2026',
  },
  {
    id: 'doc-12',
    folderId: 'folder-policies-sec',
    reference: 'MHL-POL-0018',
    title: 'Records Retention & Legal Hold Policy',
    fileName: 'Records Retention Policy.pdf',
    fileKind: 'pdf',
    companyId: 'comp-1',
    companyName: 'Meridian Holdings',
    department: 'Legal & Compliance',
    category: 'Policy',
    ownerName: 'E. Okafor (Demo)',
    revision: 'Rev. 2.2',
    status: 'effective',
    classification: 'internal',
    lastModifiedIso: '2026-11-28',
    lastModifiedLabel: '28 Nov 2026',
  },
];

export const DEMO_ATTENTION_ITEMS: AttentionItem[] = [
  {
    id: 'att-1',
    title: 'Review Master Vendor Compliance Schedule',
    meta: 'Pending approval · Legal & Compliance',
    category: 'pending_approval',
    badgeLabel: 'Pending',
    badgeTone: 'warning',
    href: '/documents',
  },
  {
    id: 'att-2',
    title: 'Renew Fleet Hazardous Transport Licence',
    meta: 'Crestline Logistics · Expired record',
    category: 'expiring_document',
    badgeLabel: 'Expired',
    badgeTone: 'danger',
    href: '/governance/review-expiry',
  },
  {
    id: 'att-3',
    title: 'Verify Quarterly Governance Audit Summary',
    meta: 'Approved · Ready to publish effective',
    category: 'personal_task',
    badgeLabel: 'Approved',
    badgeTone: 'success',
    href: '/tasks',
  },
  {
    id: 'att-4',
    title: 'Complete Site Engineering Drawing Control Plan',
    meta: 'Apex Engineering · Draft in progress',
    category: 'upcoming_review',
    badgeLabel: 'Draft',
    badgeTone: 'neutral',
    href: '/documents',
  },
];

export const DEMO_RECENT_ACTIVITY: RecentActivityItem[] = [
  {
    id: 'act-1',
    actorName: 'Elizabeth Okafor',
    actorInitials: 'EO',
    actionText: 'submitted for approval',
    documentTitle: 'Master Vendor Compliance Schedule',
    timeAgo: 'Demo · 15 Dec 2026',
  },
  {
    id: 'act-2',
    actorName: 'Daniel Boateng',
    actorInitials: 'DB',
    actionText: 'marked approved',
    documentTitle: 'Quarterly Governance Audit Summary',
    timeAgo: 'Demo · 14 Dec 2026',
  },
  {
    id: 'act-3',
    actorName: 'Amina Mensah',
    actorInitials: 'AM',
    actionText: 'published effective revision',
    documentTitle: 'Group Information Security Policy',
    timeAgo: 'Demo · 16 Dec 2026',
  },
  {
    id: 'act-4',
    actorName: 'James Lawson',
    actorInitials: 'JL',
    actionText: 'updated controlled manual',
    documentTitle: 'Laboratory Quality Control Manual',
    timeAgo: 'Demo · 12 Dec 2026',
  },
];

const LIFECYCLE_LABELS: Array<{ status: LifecycleStatus; label: string }> = [
  { status: 'effective', label: 'Effective' },
  { status: 'approved', label: 'Approved' },
  { status: 'pending_approval', label: 'Pending approval' },
  { status: 'draft', label: 'Draft' },
  { status: 'expired', label: 'Expired' },
  { status: 'archived', label: 'Archived' },
];

export function buildDemoDashboardData(companyScopeId: string): MasterDashboardData {
  const scopedDocs =
    companyScopeId === 'all'
      ? DEMO_DOCUMENTS
      : DEMO_DOCUMENTS.filter((doc) => doc.companyId === companyScopeId);

  const totalDocuments = scopedDocs.length;
  const countByStatus = (status: LifecycleStatus) =>
    scopedDocs.filter((doc) => doc.status === status).length;

  const pendingApprovals = countByStatus('pending_approval');
  const expiredCount = countByStatus('expired');
  const effectiveCount = countByStatus('effective');
  const approvedCount = countByStatus('approved');

  const companyMap = new Map<string, CompanyDistributionItem>();
  for (const doc of scopedDocs) {
    const existing = companyMap.get(doc.companyId);
    if (existing) {
      existing.count += 1;
    } else {
      companyMap.set(doc.companyId, {
        companyId: doc.companyId,
        companyName: doc.companyName,
        count: 1,
      });
    }
  }

  const companyDistribution = Array.from(companyMap.values()).sort((a, b) => b.count - a.count);

  const lifecycleSegments: LifecycleSegment[] = LIFECYCLE_LABELS.map(({ status, label }) => {
    const count = countByStatus(status);
    const percentage = totalDocuments > 0 ? Math.round((count / totalDocuments) * 1000) / 10 : 0;
    return { status, label, count, percentage };
  });

  const activeCompany = DEMO_COMPANIES.find((c) => c.id === companyScopeId);

  return {
    isDemo: true,
    workspaceName: DEMO_WORKSPACES[0]?.name ?? 'Demo Workspace',
    companyScopeLabel: activeCompany?.name ?? 'All companies',
    userDisplayName: DEMO_USER_PROFILE.displayName,
    metrics: [
      {
        key: 'total',
        label: 'Total documents',
        value: totalDocuments,
        caption: 'Synthetic demo register',
        tone: 'brand',
        availability: 'demo',
      },
      {
        key: 'pending',
        label: 'Pending approvals',
        value: pendingApprovals,
        caption: 'Workflow engine pending',
        tone: 'warning',
        availability: 'demo',
      },
      {
        key: 'expiring',
        label: 'Expiring / expired',
        value: expiredCount,
        caption: 'Review scheduler pending',
        tone: 'danger',
        availability: 'demo',
      },
      {
        key: 'overdue',
        label: 'Overdue reviews',
        value: null,
        caption: 'Review tracking unavailable',
        tone: 'info',
        availability: 'unavailable',
      },
    ],
    companyDistribution,
    lifecycleTotal: totalDocuments,
    lifecycleHeadlineCount: effectiveCount,
    lifecycleHeadlinePercent:
      totalDocuments > 0 ? Math.round((effectiveCount / totalDocuments) * 1000) / 10 : 0,
    lifecycleSegments: lifecycleSegments.map((seg) =>
      seg.status === 'approved'
        ? { ...seg, label: `Approved (${approvedCount} awaiting effective)` }
        : seg,
    ),
    needsAttention: DEMO_ATTENTION_ITEMS,
    recentActivity: DEMO_RECENT_ACTIVITY,
    capabilities: {
      canCreateDocument: false,
      canExportReport: false,
      canManageFolders: false,
      canBulkModify: false,
    },
  };
}

export const SIGNIN_PREVIEW_DATA: SignInPreviewCardData = {
  title: 'Enterprise document library',
  subtitle: 'Sample Workspace · Controlled Repository',
  folders: [
    { name: 'Policies', countLabel: 'Controlled manuals' },
    { name: 'Governance', countLabel: 'Audit & compliance' },
  ],
  sampleFileName: 'Information Security Policy.pdf',
  sampleMeta: 'ORG-SEC-POL-001 · Rev. 2.0',
  attribution: 'Powered by VethanCon Technologies Limited',
};
