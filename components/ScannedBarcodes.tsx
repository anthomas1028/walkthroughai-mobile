import { palette } from "../constants/workspace";
import { Pressable, Text, View } from 'react-native';
import { displayBarcode, type BarcodeScan } from '../lib/barcode-scans';
export function ScannedBarcodes({ scans, onRemove }: { scans?: BarcodeScan[]; onRemove?: (scan: BarcodeScan) => void }) {
  if (!scans?.length) return null;
  return <View style={{ marginVertical: 10 }}><Text style={{ color: palette.link, fontWeight: '700', fontSize: 13 }}>Scanned codes · not classified as part numbers</Text>
    {scans.map((scan, index) => <View key={`${scan.type}-${scan.value}-${index}`} style={{ borderBottomWidth: 1, borderBottomColor: palette.line, paddingVertical: 8 }}><Text selectable style={{ color: palette.ink, fontSize: 14 }}>{displayBarcode(scan.value)}</Text><Text style={{ color: palette.muted, fontSize: 12, marginTop: 3 }}>{scan.type === 'qr' ? 'QR code' : scan.type}{scan.quantity ? ` · Qty ${scan.quantity}` : ''}{'labelPhotoId' in scan && scan.labelPhotoId ? ' · Label photo attached' : ''}</Text>{onRemove ? <Pressable accessibilityRole="button" accessibilityLabel={`Remove scanned code ${displayBarcode(scan.value)}`} onPress={() => onRemove(scan)} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: palette.danger, fontSize: 12 }}>Remove scan</Text></Pressable> : null}</View>)}
  </View>;
}
