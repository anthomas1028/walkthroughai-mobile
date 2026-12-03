import { palette } from "../constants/workspace";
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LabelSourcePhoto } from './LabelSourcePhoto';
import type { PartPhoto, SourcingPart } from '../lib/part-photos';

type ReviewRow = {
  id: number; item_number: number; photo?: string | null; location?: string | null;
  description?: string | null; label_text?: string | null; source_bbox?: unknown; source_identifier_bbox?: unknown;
  vendor?: string | null; vendor_part_number?: string | null; manufacturer_part_number?: string | null; part_number?: string | null;
  customer_part_number?: string | null; fastenal_part_number?: string | null; part?: SourcingPart;
};

export function reviewReasons(item: ReviewRow) {
  const reasons: string[] = [];
  if (!item.description?.trim() || /^inventory item$/i.test(item.description.trim())) reasons.push('Missing description');
  if (![item.vendor_part_number, item.manufacturer_part_number, item.part_number, item.customer_part_number,
      item.fastenal_part_number, ...(item.part?.observed_numbers || [])].some(code => code?.trim())) reasons.push('Missing part number');
  if (item.vendor_part_number?.trim() && !item.vendor?.trim()) reasons.push('Missing vendor');
  if (item.part?.possible_duplicate_lines?.length) reasons.push('Possible duplicate');
  return reasons;
}

function photoTitle(name: string) {
  const match = /^photo_(\d+)\.[^.]+$/i.exec(name);
  return match ? 'Photo ' + Number(match[1]) : name || 'No source photo';
}

export function PhotoReviewQueue<T extends ReviewRow>({ items, inventory, originals, photosFor, open }: {
  items: T[]; inventory: T[]; originals: ReviewRow[]; photosFor: (row: T) => PartPhoto[]; open: (row: T) => void;
}) {
  const groups = useMemo(() => {
    const grouped = new Map<string, { photo?: PartPhoto; rows: T[] }>();
    for (const row of items) {
      const photos = photosFor(row);
      const photo = photos.find(p => p.item_id === row.id && p.uri) || photos[0];
      const key = photo?.name || '';
      const group = grouped.get(key) || { photo, rows: [] };
      group.rows.push(row);
      grouped.set(key, group);
    }
    return [...grouped.entries()].sort(([a], [b]) => !a ? 1 : !b ? -1 : a.localeCompare(b, undefined, {numeric: true}));
  }, [items, photosFor]);
  const [openPhoto, setOpenPhoto] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const byLine = useMemo(() => new Map(inventory.map(i => [i.item_number, i])), [inventory]);
  const byId = useMemo(() => new Map(originals.map(i => [i.id, i])), [originals]);
  const photoCount = groups.filter(([name]) => name).length;
  return <View style={styles.list}>
    <Text style={styles.summary}>{items.length} {items.length === 1 ? 'line' : 'lines'} to review · {photoCount} {photoCount === 1 ? 'photo' : 'photos'}</Text>
    {groups.map(([name, group]) => {
      const expanded = openPhoto === name;
      const row = group.rows.find(i => i.id === selectedId) || group.rows[0];
      const photo = photosFor(row).find(p => p.name === name);
      const source = photo && byId.get(photo.item_id);
      const box = source?.photo?.split(',')[0]?.trim() === name ? source?.source_identifier_bbox || source?.source_bbox : undefined;
      const areas = [...new Set(group.rows.map(item => item.location).filter(Boolean))];
      return <View key={name} style={styles.card}>
        <Pressable accessibilityRole="button" accessibilityState={{expanded}} onPress={() => {
          setOpenPhoto(expanded ? null : name); setSelectedId(null);
        }} style={styles.header}>
          <View style={styles.grow}><Text style={styles.title}>{photoTitle(name)}</Text>
            <Text style={styles.meta}>{[areas.join(', '), group.rows.length + (group.rows.length === 1 ? ' line' : ' lines')].filter(Boolean).join(' · ')}</Text></View>
          <Text style={styles.action}>{expanded ? 'Close' : 'Review'}</Text>
        </Pressable>
        {expanded && <View style={styles.body}>
          {group.rows.map(item => <Pressable key={item.id} accessibilityRole="button" accessibilityState={{selected: item.id === row.id}}
            onPress={() => setSelectedId(item.id)} style={[styles.line, item.id === row.id && styles.selected]}>
            <Text style={styles.title}>Line {item.item_number} · {item.description || item.vendor_part_number || item.part_number || 'Unidentified item'}</Text>
            <Text style={styles.reason}>{reviewReasons(item).join(' · ')}</Text>
          </Pressable>)}
          {photo?.uri ? <LabelSourcePhoto key={name} uri={photo.uri} box={box} review /> :
            <Text style={styles.meta}>Source photo unavailable</Text>}
          {!!source?.label_text && <Text selectable style={styles.meta}>{source.label_text}</Text>}
          <Pressable accessibilityRole="button" style={styles.button} onPress={() => open(row)}>
            <Text style={styles.action}>Open line {row.item_number} details</Text>
          </Pressable>
          {(row.part?.possible_duplicate_lines || []).map(line => {
            const match = byLine.get(line);
            return match && <Pressable key={line} accessibilityRole="button" style={styles.button} onPress={() => open(match)}>
              <Text style={styles.action}>Compare with line {line} · {match.description || match.vendor_part_number || 'Item'}</Text>
            </Pressable>;
          })}
        </View>}
      </View>;
    })}
  </View>;
}
const styles = StyleSheet.create({
  list: {gap: 10}, summary: {color:palette.muted,fontSize:15,marginBottom:4},
  card: {borderRadius:12,borderWidth:1,borderColor:palette.line,backgroundColor:palette.paper,overflow:'hidden'},
  header:{padding:15, minHeight:56,flexDirection:'row',alignItems:'center',gap:10},
  grow:{flex:1}, title:{fontSize:16,color:palette.ink,fontWeight:'600'}, meta:{fontSize:14,color:palette.muted,marginTop:4},
  action:{color:palette.link,fontWeight:'700',fontSize:15}, body:{padding:12,gap:8},
  line:{padding:10,borderWidth:1,borderColor:palette.line,borderRadius:8,minHeight:44},
  selected:{borderColor:palette.blue,backgroundColor:palette.tint}, reason:{color:palette.warning,fontSize:14,marginTop:3},
  button:{paddingVertical:10,minHeight:44,justifyContent:'center'},
});
