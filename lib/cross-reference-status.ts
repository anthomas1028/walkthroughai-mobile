import type {FastenalMatch, SourcingPart} from './part-photos';

export type ReferenceItem = {
  id: number; item_number?: number; vendor?: string | null; vendor_part_number?: string | null;
  manufacturer?: string | null; manufacturer_part_number?: string | null; description?: string | null;
  fastenal_match?: FastenalMatch | null; part?: SourcingPart;
};

export const referenceStatuses = ['Suggested', 'Needs review', 'Catalog match', 'Verified', 'Ready to look up', 'Unresolved', 'No lookup identifier'] as const;
export type ReferenceStatus = typeof referenceStatuses[number];

export function referenceMatch(item: ReferenceItem) {
  return item.part ? item.part.fastenal_match : item.fastenal_match;
}

export function referenceStatus(item: ReferenceItem): ReferenceStatus {
  const match = referenceMatch(item);
  switch (match?.label) {
    case 'Suggested Equivalent':
    case 'Suggested equivalent': return 'Suggested';
    case 'Needs review': return 'Needs review';
    case 'Exact Match':
    case 'Published cross-reference': return 'Catalog match';
    case 'Verified cross-reference':
    case 'Saved cross-reference':
    case 'Workspace verified': return 'Verified';
    case 'Unresolved': return 'Unresolved';
  }
  const hasVendor = !!item.vendor_part_number?.trim() && ['GRAINGER', 'ULINE'].includes(item.vendor?.trim().toUpperCase() || '');
  const manufacturer = item.manufacturer?.trim().toUpperCase().replace(/\.$/, '') || '';
  const hasModel = !!item.manufacturer_part_number?.trim() && !!manufacturer && !['UNKNOWN','APPROVED VENDOR','N/A'].includes(manufacturer);
  return hasVendor || hasModel ? 'Ready to look up' : 'No lookup identifier';
}

export function referenceCounts(items: ReferenceItem[]) {
  const counts = Object.fromEntries(referenceStatuses.map(status => [status, 0])) as Record<ReferenceStatus, number>;
  for (const item of items) counts[referenceStatus(item)]++;
  return counts;
}
