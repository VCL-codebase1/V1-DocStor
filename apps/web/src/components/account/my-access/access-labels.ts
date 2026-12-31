import type { PersonalScope, PersonalClearance } from '@v1-docstor/contracts';

export function scopeName({ company, department }: PersonalScope) {
  if (department)
    return company ? company + ' / ' + department : 'Group department / ' + department;
  return company ?? 'Whole workspace';
}

export function clearanceSummary(rows: PersonalClearance[]) {
  const top = rows.reduce<PersonalClearance | null>(
    (best, row) => (row.rank > (best?.rank ?? 2) ? row : best),
    null,
  );
  return top?.label ?? 'Internal';
}

export function roleLabel(names: string[]) {
  const roles = [...new Set(names)];
  const first = roles[0];
  if (!first) return 'No active role';
  return roles.length > 1 ? first + ' +' + (roles.length - 1) : first;
}

export function expiryText(value: string | null) {
  return value
    ? 'Expires ' +
        new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
    : '';
}
