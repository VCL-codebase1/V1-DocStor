import { ModulePlaceholder } from '@/components/shared/module-placeholder';

export default function AdministrationPage() {
  return (
    <ModulePlaceholder
      title="Users & Roles"
      description="Tenant memberships, role assignments and default-deny RBAC policies."
      plannedPhase="User invitations and role management will be enabled shortly."
    />
  );
}
