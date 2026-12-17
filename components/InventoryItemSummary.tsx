import { palette } from "../constants/workspace";
import { FastenalPart } from './FastenalPart';
import type { BarcodeScan } from '../lib/barcode-scans';
import type { FastenalMatch } from '../lib/part-photos';
import { useState, type ReactNode } from 'react';
import { Image, Pressable, Text, View } from 'react-native';

export function InventoryItemSummary({ title, identifier, identifierLabel, fastenalMatch, photoUri, quantity, scans, location, status, onPhoto, children }: {
  title: string; identifier: string; identifierLabel: string; fastenalMatch?: FastenalMatch | null; photoUri?: string; quantity?: number; scans?: BarcodeScan[];
  location: string; status: 'Ready' | 'Needs details' | 'Saved' | 'Missing details' | 'Saving'; onPhoto: () => void; children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const color = (status === 'Needs details' || status === 'Missing details') ? palette.warning : palette.success;
  return <View>
    <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
      {photoUri ? <Pressable accessibilityRole="button" accessibilityLabel="View item source photo" onPress={onPhoto}>
        <Image source={{ uri: photoUri }} resizeMode="cover" style={{ width: 64, height: 72, borderRadius: 10 }} />
      </Pressable> : <View style={{ width: 64, height: 72, borderRadius: 10, backgroundColor: palette.tint, justifyContent: 'center', padding: 6 }}><Text style={{ color: palette.link, textAlign: 'center', fontSize: 12 }}>No photo</Text></View>}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ color, fontSize: 12, fontWeight: '700', marginBottom: 4 }}>{scans?.[0]?.scan_order ? `Scan #${scans[0].scan_order} · ` : ''}{status}</Text>
        <Text style={{ color: palette.ink, fontSize: 16, fontWeight: '700' }}>{title}</Text>
        <Text selectable style={{ color: palette.link, marginTop: 5 }}>{identifierLabel}: {identifier || 'Not captured'}</Text>
        <FastenalPart match={fastenalMatch} />
        <Text style={{ color: palette.muted, fontSize: 13, marginTop: 5 }}>{location || 'Unassigned'} · Counted: {quantity ?? 'Not entered'}</Text>
        {scans?.map(scan => scan.notes ? <Text key={scan.value} selectable style={{ color: palette.ink, fontSize: 14, marginTop: 5 }}>
          {scans.length > 1 ? `${scan.value} · ` : ''}{scan.notes}
        </Text> : null)}
      </View>
    </View>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)} style={{ minHeight: 44, justifyContent: 'center' }}>
      <Text style={{ color: palette.link, fontWeight: '600' }}>{expanded ? 'Hide details −' : 'Details & notes +'}</Text>
    </Pressable>
    {expanded && children}
  </View>;
}
