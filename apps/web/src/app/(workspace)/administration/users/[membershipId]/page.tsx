import { UserMembershipDetailView } from '@/components/tenant/admin/user-membership-detail-view';

export default async function AdministrationUserDetailPage({
  params,
}: {
  params: Promise<{ membershipId: string }>;
}) {
  const { membershipId } = await params;
  return <UserMembershipDetailView membershipId={membershipId} />;
}
