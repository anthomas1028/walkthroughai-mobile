import { attachBarcode, displayBarcode, scanKey, type BarcodeScan } from './barcode-scans';
export type CapturedScan = BarcodeScan & { id: string; labelPhotoId?: string };
export type ScanGroup = { name: string; scans?: CapturedScan[]; photos?: { id: string }[] };
export function isScanReference(photo: string | null | undefined) { return !!photo?.startsWith('scan_'); }

// Drafts from before numbered scans have camera times. Keep their stable order on ties,
// and place them before any scans added after the app updates.
function compareScans(a: BarcodeScan, b: BarcodeScan) {
  return (a.scan_order ?? 0) - (b.scan_order ?? 0)
    || (a.captured_at || '').localeCompare(b.captured_at || '');
}

export function captureLog(groups: ScanGroup[]) {
  return groups.flatMap(group => (group.scans || []).map(scan => ({ ...scan, location: group.name })))
    .sort(compareScans)
    .map((scan, i) => ({ ...scan, scan_order: scan.scan_order ?? i + 1 }));
}

// Reorder whole rows in the slots occupied by scans. Non-scanned rows and the
// original photo numbering are independent of when attached labels finish OCR.
export function inScanOrder<T extends { scanned_barcodes?: BarcodeScan[] }>(rows: T[]): T[] {
  const scanned = rows.filter(row => row.scanned_barcodes?.length);
  if (scanned.length < 2) return rows;
  scanned.sort((a, b) => compareScans(a.scanned_barcodes![0], b.scanned_barcodes![0]));
  let cursor = 0;
  return rows.map(row => row.scanned_barcodes?.length ? scanned[cursor++] : row);
}

export function captureScanRows(groups: ScanGroup[]) {
  const photos = groups.flatMap(group => group.photos || []);
  const photoNames = new Map(photos.map((photo, i) => [photo.id, `photo_${String(i + 1).padStart(3, '0')}.jpg`]));
  return captureLog(groups).map(({ location, ...scan }) => {
    const label = scan.labelPhotoId && photoNames.get(scan.labelPhotoId);
    return attachBarcode({
      photo: label || `scan_${scan.id}`, location,
      description: `${scan.type === 'qr' ? 'QR code' : 'Barcode scan'} · ${displayBarcode(scan.value)}`,
      part_number: '', manufacturer_part_number: '', vendor_part_number: '', customer_part_number: '', fastenal_part_number: '',
      manufacturer: '', vendor: '', size_specification: '', package_quantity: '', label_text: '', confidence: 0,
      notes: label ? 'Code with an attached label photo. Verify product details.' : 'Code only. Verify the product and number type against the label.',
      is_confirmed: false, review_needed: true,
    }, scan);
  });
}

export function addAreaScan<T extends { scans?: CapturedScan[] }>(group: T, scan: BarcodeScan, id: string) {
  const existing = group.scans || [];
  if (existing.some(value => scanKey(value) === scanKey(scan))) return group;
  if (existing.length >= 100) throw new Error('This area already has 100 scans. Start another walkthrough for more items.');
  return { ...group, scans: [...existing, { ...scan, id }] };
}

// Pair only when OCR found a single item in the explicitly attached label photo.
// Multi-product photos keep their barcode row separate for employee review.
export function mergeCaptureScans<T extends { photo?: string; scanned_barcodes?: BarcodeScan[]; notes?: string }>(recognized: T[], scans: T[]): T[] {
  const merged = [...recognized];
  for (const row of scans) {
    const matches = merged.map((item, index) => ({ item, index })).filter(({ item }) => item.photo === row.photo);
    if (!isScanReference(row.photo) && matches.length === 1) {
      const { item, index } = matches[0];
      let next = item;
      for (const scan of row.scanned_barcodes || []) next = attachBarcode(next, scan);
      const lines = (next.notes || '').split('\n');
      const other = (row.notes || '').split('\n').filter(line => line && !lines.includes(line));
      merged[index] = { ...next, notes: [next.notes, ...other].filter(Boolean).join('\n') };
    } else merged.push(row);
  }
  return inScanOrder(merged);
}
