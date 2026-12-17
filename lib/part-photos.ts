export type PartPhoto = { name: string; item_id: number; uri?: string };
export type FastenalMatch = { sku: string; label: 'Exact Match' | 'Suggested Equivalent' | 'Published cross-reference' | 'Saved cross-reference' | 'Verified cross-reference' | 'Workspace verified' | 'Needs review' | 'Suggested equivalent' | 'Unresolved'; url?: string; reason?: string; specification?: string; supplier_url?: string|null; source_url?: string|null; alternatives?: {sku:string;url:string}[] };
export type SourcingPart = {
  observed_numbers?: string[];
  possible_duplicate_lines?: number[];
  fastenal_match?: FastenalMatch | null;
  item_ids: number[];
  summary: Partial<Record<'manufacturer' | 'manufacturer_part_number' | 'vendor' | 'vendor_part_number' |
    'package_quantity' | 'description' | 'size_specification', string | null>>;
  photos: PartPhoto[];
};

export function savedParts<T extends { id: number; scanned_barcodes?: unknown[] }>(items: T[], parts?: SourcingPart[]) {
  if (!parts) return items.map(item => ({ ...item, part: undefined as SourcingPart | undefined }));
  const byId = new Map(items.map(item => [item.id, item]));
  return parts.flatMap((part, index) => {
    const primary = part.item_ids.map(id => byId.get(id)).find(row => row?.scanned_barcodes?.length)
      ?? byId.get(part.item_ids[0]);
    return primary ? [{ ...primary, ...part.summary, item_number: index + 1, part }] : [];
  });
}
