import { RoleEditorView } from '@/components/tenant/admin/role-editor-view';

export default async function AdministrationRoleDetailPage({
  params,
}: {
  params: Promise<{ roleId: string }>;
}) {
  const { roleId } = await params;
  return <RoleEditorView roleId={roleId} />;
}
