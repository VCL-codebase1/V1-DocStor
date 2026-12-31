export interface PersonalScope {
  company: string | null;
  department: string | null;
}
export interface PersonalPermission {
  code: string;
  description: string;
  available: boolean;
}
export interface PersonalRole extends PersonalScope {
  assignmentId: string;
  name: string;
  scope: 'tenant' | 'company' | 'department';
  expiresAt: string | null;
  permissions: PersonalPermission[];
}
export interface PersonalCompany {
  name: string;
  jobTitle: string | null;
  primary: boolean;
  departments: string[];
}
export interface PersonalClearance extends PersonalScope {
  label: string;
  rank: number;
  expiresAt: string | null;
}
export interface PersonalAuthority extends PersonalScope {
  category: string | null;
  level: number;
  canPublish: boolean;
  oversight: boolean;
}
export interface MyAccess {
  jobTitle: string | null;
  companies: PersonalCompany[];
  groupDepartments: string[];
  roles: PersonalRole[];
  clearances: PersonalClearance[];
  authority: PersonalAuthority | null;
}
