export type NavGroupId = 'workspace' | 'governance' | 'administration';

export interface NavItemConfig {
  key: string;
  label: string;
  href: string;
  group: NavGroupId;
  implemented: boolean;
  description: string;
  plannedPhase?: string;
}
