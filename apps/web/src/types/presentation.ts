export type FeatureAvailability = 'available' | 'demo' | 'unavailable';

export type ViewStateMode = 'ready' | 'loading' | 'empty' | 'error';

export type LifecycleStatus =
  'draft' | 'pending_approval' | 'approved' | 'effective' | 'expired' | 'archived';

export type ClassificationLevel = 'public' | 'internal' | 'confidential' | 'restricted';

export type FileKind = 'pdf' | 'docx' | 'xlsx';

export interface PermissionScope {
  canCreateDocument: boolean;
  canExportReport: boolean;
  canManageFolders: boolean;
  canBulkModify: boolean;
}

export interface WorkspaceOption {
  id: string;
  name: string;
  initials: string;
  scopeLabel: string;
}

export interface CompanyOption {
  id: string;
  name: string;
  code: string;
}

export interface UserProfileView {
  displayName: string;
  initials: string;
  accessScopeLabel: string;
  isDemo: boolean;
}

export interface StorageSummary {
  usedGb: number;
  quotaGb: number;
  isDemo: boolean;
}

export interface DashboardMetric {
  key: string;
  label: string;
  value: number | null;
  caption: string;
  tone: 'brand' | 'warning' | 'danger' | 'info';
  availability: FeatureAvailability;
}

export interface CompanyDistributionItem {
  companyId: string;
  companyName: string;
  count: number;
}

export interface LifecycleSegment {
  status: LifecycleStatus;
  label: string;
  count: number;
  percentage: number;
}

export type AttentionCategory =
  | 'personal_task'
  | 'organisational_alert'
  | 'pending_approval'
  | 'upcoming_review'
  | 'expiring_document';

export interface AttentionItem {
  id: string;
  title: string;
  meta: string;
  category: AttentionCategory;
  badgeLabel: string;
  badgeTone: 'warning' | 'danger' | 'success' | 'neutral';
  href: string;
}

export interface RecentActivityItem {
  id: string;
  actorName: string;
  actorInitials: string;
  actionText: string;
  documentTitle: string;
  timeAgo: string;
}

export interface MasterDashboardData {
  isDemo: boolean;
  workspaceName: string;
  companyScopeLabel: string;
  userDisplayName: string;
  metrics: DashboardMetric[];
  companyDistribution: CompanyDistributionItem[];
  lifecycleTotal: number;
  lifecycleHeadlineCount: number;
  lifecycleHeadlinePercent: number;
  lifecycleSegments: LifecycleSegment[];
  needsAttention: AttentionItem[];
  recentActivity: RecentActivityItem[];
  capabilities: PermissionScope;
}

export interface LibraryFolder {
  id: string;
  parentId: string | null;
  name: string;
  fileCount: number;
  sizeLabel: string;
}

export interface LibraryDocument {
  id: string;
  folderId: string;
  reference: string;
  title: string;
  fileName: string;
  fileKind: FileKind;
  companyId: string;
  companyName: string;
  department: string;
  category: string;
  ownerName: string;
  revision: string;
  status: LifecycleStatus;
  classification: ClassificationLevel;
  lastModifiedIso: string;
  lastModifiedLabel: string;
}

export interface DocumentLibraryFilters {
  query: string;
  companyId: string;
  department: string;
  category: string;
  status: string;
  fileKind: string;
  classification: string;
}

export interface SignInPreviewCardData {
  title: string;
  subtitle: string;
  folders: Array<{ name: string; countLabel: string }>;
  sampleFileName: string;
  sampleMeta: string;
  attribution: string;
}
