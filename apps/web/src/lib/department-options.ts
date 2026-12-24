import type {
  CompanySummaryItem,
  CreateDepartmentInput,
  DepartmentSummaryItem,
} from '@v1-docstor/contracts';

export function ownerOptions(companies: CompanySummaryItem[], allowGroup: boolean) {
  const options = companies.map((c) => ({ value: c.id, label: c.displayName }));
  return allowGroup ? [{ value: 'group', label: 'Group departments' }, ...options] : options;
}

export function departmentOwner(owner?: string) {
  return owner === 'group' ? null : owner;
}

export function servesOwner(department: DepartmentSummaryItem, companyId: string | null) {
  if (department.status !== 'active') return false;
  if (department.scope === 'company') return department.companyId === companyId;
  return (
    !companyId ||
    department.coverage === 'all' ||
    department.coveredCompanies.some((c) => c.id === companyId)
  );
}

export function buildDepartmentInitialValues(
  editing: DepartmentSummaryItem | null,
): Partial<CreateDepartmentInput> {
  if (!editing) {
    return {
      scope: 'company',
      companyId: undefined,
      coverage: undefined,
      coveredCompanyIds: undefined,
      name: undefined,
      code: undefined,
      description: undefined,
      parentDepartmentId: undefined,
    };
  }
  return {
    scope: editing.scope,
    companyId: editing.companyId ?? undefined,
    coverage: editing.coverage ?? undefined,
    coveredCompanyIds:
      editing.scope === 'group' && editing.coverage === 'selected'
        ? editing.coveredCompanies.map((c) => c.id)
        : undefined,
    name: editing.name,
    code: editing.code,
    description: editing.description ?? undefined,
    parentDepartmentId: editing.parentDepartmentId ?? undefined,
  };
}

export function buildDepartmentCompanyOptions(
  companies: CompanySummaryItem[],
  editing: DepartmentSummaryItem | null,
): Array<{ value: string; label: string }> {
  const map = new Map<string, string>();
  for (const c of companies) {
    if (c.status === 'active') map.set(c.id, c.displayName);
  }
  if (editing?.companyId && !map.has(editing.companyId)) {
    const matched = companies.find((c) => c.id === editing.companyId);
    map.set(editing.companyId, matched?.displayName ?? editing.companyName ?? editing.companyId);
  }
  if (editing) {
    for (const c of editing.coveredCompanies) {
      if (!map.has(c.id)) map.set(c.id, c.name);
    }
  }
  return Array.from(map.entries()).map(([value, label]) => ({ value, label }));
}

export function buildParentDepartmentOptions(
  candidates: DepartmentSummaryItem[] | undefined,
  editing: DepartmentSummaryItem | null,
): Array<{ value: string; label: string }> {
  const list = (candidates ?? [])
    .filter((d) => d.id !== editing?.id)
    .map((d) => ({ value: d.id, label: `${d.name} (${d.code})` }));
  if (
    editing?.parentDepartmentId &&
    !list.some((item) => item.value === editing.parentDepartmentId)
  ) {
    list.push({
      value: editing.parentDepartmentId,
      label: editing.parentDepartmentName ?? editing.parentDepartmentId,
    });
  }
  return list;
}
