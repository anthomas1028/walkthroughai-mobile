import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { palette } from "../constants/workspace";
import { displayBarcode, SCAN_NOTE_LIMIT, type BarcodeScan } from "../lib/barcode-scans";

type Props<T extends BarcodeScan> = {
  scans?: T[];
  onRemove?: (scan: T) => void;
  onNoteChange?: (scan: T, value: string) => void;
  capture?: boolean;
};

export function ScannedBarcodes<T extends BarcodeScan>({ scans, onRemove, onNoteChange, capture }: Props<T>) {
  const [editing, setEditing] = useState<string | null>(null);
  if (!scans?.length) return null;
  return (
    <View style={styles.list}>
      <Text style={styles.title}>{capture ? "Scan order" : "Scanned codes"}</Text>
      {scans.map((scan) => {
        const key = 'id' in scan && typeof scan.id === 'string' ? scan.id : JSON.stringify([scan.type, scan.value]);
        const code = displayBarcode(scan.value);
        const active = editing === key && !!onNoteChange;
        const metadata = [
          'location' in scan && scan.location,
          scan.type === 'qr' ? 'QR code' : scan.type.toUpperCase(),
          scan.quantity && `Qty ${scan.quantity}`,
          'labelPhotoId' in scan && scan.labelPhotoId && 'Label photo attached',
        ].filter(Boolean).join(' · ');
        return (
          <View key={key} style={styles.entry}>
            <View style={styles.row}>
              {scan.scan_order ? <Text style={styles.number}>#{scan.scan_order}</Text> : null}
              <Text selectable style={styles.code}>{code}</Text>
            </View>
            <Text style={styles.meta}>{metadata}</Text>
            {active ? (
              <TextInput
                accessibilityLabel={`Notes for ${code}`}
                placeholder="Notes (optional)"
                placeholderTextColor={palette.muted}
                autoFocus multiline maxLength={SCAN_NOTE_LIMIT}
                value={scan.notes || ""}
                onChangeText={value => onNoteChange(scan, value)}
                style={styles.input}
              />
            ) : scan.notes ? <Text selectable style={styles.note}>{scan.notes}</Text> : null}
            {(onRemove || onNoteChange) && <View style={styles.actions}>
              {onNoteChange && <Pressable accessibilityRole="button" accessibilityLabel={`${active ? 'Done editing notes' : scan.notes ? 'Edit notes' : 'Add notes'} for ${code}`}
                onPress={() => setEditing(active ? null : key)} style={styles.action}>
                <Text style={styles.link}>{active ? "Done" : scan.notes ? "Edit notes" : "Add notes"}</Text>
              </Pressable>}
              {onRemove && <Pressable accessibilityRole="button" accessibilityLabel={`Remove scanned code ${code}`} onPress={() => onRemove(scan)} style={styles.action}>
                <Text style={styles.remove}>Remove scan</Text>
              </Pressable>}
            </View>}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { marginVertical: 10, backgroundColor: palette.paper, borderRadius: 14, padding: 14 },
  title: { color: palette.ink, fontSize: 17, fontWeight: "700" },
  entry: { marginTop: 10, borderTopWidth: 1, borderTopColor: palette.line, paddingTop: 12, gap: 6 },
  row: { flexDirection: "row", gap: 9, alignItems: "flex-start" },
  number: { color: palette.link, backgroundColor: palette.tint, fontWeight: "700", fontSize: 14, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  code: { flex: 1, color: palette.ink, fontWeight: "700", fontSize: 16, lineHeight: 22 },
  meta: { color: palette.muted, fontSize: 13 },
  note: { color: palette.ink, fontSize: 15, lineHeight: 21 },
  input: { minHeight: 70, maxHeight: 160, borderWidth: 1, borderColor: palette.field, borderRadius: 9, padding: 10, color: palette.ink, fontSize: 16, textAlignVertical: "top" },
  actions: { flexDirection: "row", justifyContent: "space-between", flexWrap: "wrap" },
  action: { minHeight: 44, justifyContent: "center" },
  link: { fontSize: 14, fontWeight: "600", color: palette.link },
  remove: { fontSize: 14, color: palette.danger },
});
