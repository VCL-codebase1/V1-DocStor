import { CompanyDetailView } from '@/components/tenant/organisation/companies/company-detail-view';

export default async function OrganisationCompanyDetailPage({
  params,
}: {
  params: Promise<{ companyId: string }>;
}) {
  const { companyId } = await params;
  return <CompanyDetailView companyId={companyId} />;
}
