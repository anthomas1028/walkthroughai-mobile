import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { memo, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppBackdrop } from '../components/AppBackdrop';
import { PhotoNavigation } from '../components/PhotoNavigation';
import { ZoomableSource } from '../components/ZoomableSource';
import { UI } from '../constants/design';
import { useBackTo } from '../lib/back-navigation';
import { useLocationPage, type LocationItem, type LocationPhoto } from '../lib/location-page';
import { createPolishedStyles } from '../lib/polished-styles';

type Params = { customerId?: string; customerName?: string; location?: string; photoCount?: string; itemCount?: string };

export default function LocationDetail() {
  const params = useLocalSearchParams<Params>();
  return <LocationGallery key={JSON.stringify([params.customerId, params.location])} {...params} />;
}

const ItemCard = memo(function ItemCard({ item, index }: { item: LocationItem; index: number }) {
  const timestamp = item.walkthrough_completed_at;
  const parsed = new Date(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(timestamp) ? timestamp : timestamp + 'Z');
  const fields = [
    ['Vendor', item.vendor], ['Manufacturer', item.manufacturer],
    ['Manufacturer Part #', item.manufacturer_part_number], ['Vendor Part #', item.vendor_part_number],
    ['Size', item.size_specification],
  ];
  return <View style={s.item}>
    <Text style={s.itemTitle}>{index + 1}. {item.description || item.manufacturer_part_number || item.vendor_part_number || item.part_number || 'Inventory Item'}</Text>
    <Text style={s.subtitle}>Walkthrough #{item.walkthrough_id} · {Number.isNaN(parsed.getTime()) ? timestamp : parsed.toLocaleString()}</Text>
    {fields.map(([label, value]) => value ? <Text key={label} style={s.line}>{label}: {value}</Text> : null)}
  </View>;
});

function LocationGallery({ customerId, customerName, location = 'Unassigned', photoCount, itemCount }: Params) {
  const goBack = useBackTo('customer');
  const [tab, setTab] = useState<'photos' | 'items'>('photos');
  const [viewer, setViewer] = useState<LocationPhoto | null>(null);
  const selected = useRef<LocationPhoto | null>(null);
  const isZoomed = useRef(false);
  const photos = useLocationPage<LocationPhoto>(Number(customerId), location, 'photos', tab === 'photos');
  const items = useLocationPage<LocationItem>(Number(customerId), location, 'items', tab === 'items');
  const page = tab === 'photos' ? photos : items;
  const photoTotal = photos.total ?? photoCount;
  const itemTotal = items.total ?? photos.itemCount ?? itemCount;
  const navigation = useMemo(() => photos.rows.map(p => ({ uri: p.photo_url, label: p.photo })), [photos.rows]);

  const open = (photo: LocationPhoto | null) => {
    isZoomed.current = false;
    selected.current = photo;
    setViewer(photo);
  };
  const nextPageInViewer = async () => {
    const current = selected.current;
    const next = await photos.load();
    if (current && current === selected.current && next.length) open(next[0]);
  };
  const more = () => {
    if (page.rows.length && page.hasMore && !page.error) void page.load();
  };
  const footer = page.error ? (
    <Pressable accessibilityRole="button" onPress={() => void page.load()} style={s.feedback}>
      <Text style={s.line}>{page.error}</Text><Text style={s.action}>Try again</Text>
    </Pressable>
  ) : page.loading ? <ActivityIndicator style={s.feedback} accessibilityLabel={'Loading ' + tab} color="#79ABFF" /> : null;
  const empty = page.total === 0 ? <Text style={s.feedbackText}>No {tab === 'items' ? 'inventory items' : 'photos'} at this location.</Text> : null;

  return <SafeAreaView style={s.safe}>
    <AppBackdrop variant="quiet" />
    <View style={s.container}>
      <View style={s.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => goBack()} style={s.back}>
          <Ionicons name="chevron-back" size={24} color="white" />
        </Pressable>
        <View style={s.heading}><Text style={s.title}>{location}</Text><Text style={s.subtitle}>{customerName || 'Customer'}</Text></View>
      </View>
      <View style={s.summary}>
        <Text style={s.summaryTitle}>Location Summary</Text>
        <Text style={s.line}>{photoTotal ?? '…'} photos · {itemTotal ?? '…'} inventory items</Text>
      </View>
      <View style={s.tabs} accessibilityRole="tablist">
        {(['photos', 'items'] as const).map(value => <Pressable key={value} accessibilityRole="tab"
          accessibilityState={{ selected: tab === value }} onPress={() => setTab(value)}
          style={[s.tab, tab === value && s.selectedTab]}>
          <Text style={s.tabText}>{value === 'photos' ? 'Photos' : 'Inventory items'}</Text>
        </Pressable>)}
      </View>
      {tab === 'photos' ? (
        <FlatList key="photos" data={photos.rows} numColumns={2} columnWrapperStyle={s.pair}
          initialNumToRender={3} maxToRenderPerBatch={2} windowSize={3} onEndReachedThreshold={0.5}
          onEndReached={more} ListFooterComponent={footer} ListEmptyComponent={empty}
          keyExtractor={p => JSON.stringify([p.walkthrough_id, p.photo])}
          renderItem={({ item, index }) => <Pressable style={s.photoCard} accessibilityRole="button"
            accessibilityLabel={'Open photo ' + (index + 1)} onPress={() => open(item)}>
            <Image source={{ uri: item.thumbnail_url }} cachePolicy="memory-disk" contentFit="cover"
              recyclingKey={item.thumbnail_url} style={StyleSheet.absoluteFill} />
            <View style={s.overlay}><Text style={s.overlayText}>#{index + 1} · {item.item_count} items</Text></View>
          </Pressable>} />
      ) : (
        <FlatList key="items" data={items.rows} initialNumToRender={6} maxToRenderPerBatch={8} windowSize={5}
          onEndReachedThreshold={0.5} onEndReached={more} ListFooterComponent={footer} ListEmptyComponent={empty}
          keyExtractor={item => String(item.id)} renderItem={({ item, index }) => <ItemCard item={item} index={index} />} />
      )}
    </View>
    <Modal visible={!!viewer} animationType="fade" presentationStyle="pageSheet" onRequestClose={() => open(null)}>
      <SafeAreaView style={s.viewer}>
        <View style={s.viewerHeader}>
          <Pressable accessibilityRole="button" onPress={() => open(null)} style={s.close}><Text style={s.action}>Close</Text></Pressable>
          <Text numberOfLines={2} style={s.viewerTitle}>{viewer?.photo}</Text><View style={s.closeSpacer} />
        </View>
        {viewer && <PhotoNavigation photos={navigation} current={{ uri: viewer.photo_url, label: viewer.photo }}
          totalCount={photos.total ?? navigation.length} onLoadNext={() => void nextPageInViewer()} isZoomed={isZoomed}
          onSelect={p => open(photos.rows.find(item => item.photo_url === p.uri) ?? null)}>
          {photos.error && <Pressable accessibilityRole="button" onPress={() => void nextPageInViewer()} style={s.feedback}>
            <Text style={s.action}>Couldn’t load the next photos · Retry</Text></Pressable>}
          <ZoomableSource key={viewer.photo_url} uri={viewer.photo_url} previewUri={viewer.thumbnail_url} isZoomed={isZoomed} />
        </PhotoNavigation>}
      </SafeAreaView>
    </Modal>
  </SafeAreaView>;
}

const s = createPolishedStyles({
  safe: { flex: 1, backgroundColor: '#091321' },
  container: { flex: 1, paddingHorizontal: UI.screenPadding, paddingTop: 14 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  heading: { flex: 1 },
  back: { width: UI.navigationSize, height: UI.navigationSize, borderRadius: 14, backgroundColor: '#17243A', alignItems: 'center', justifyContent: 'center', marginRight: 13 },
  title: { color: '#FFF', fontSize: UI.pageTitle, fontWeight: '800' },
  subtitle: { color: '#AFBED0', fontSize: 13, marginTop: 3 },
  summary: { backgroundColor: '#17283D', borderRadius: UI.cardRadius, borderWidth: 1, borderColor: '#31547D', padding: UI.cardPadding, marginBottom: 10 },
  summaryTitle: { color: '#FFF', fontSize: 18, fontWeight: '800' },
  line: { color: '#D8E2F0', fontSize: 14, marginTop: 4 },
  tabs: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  tab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: '#152338' },
  selectedTab: { backgroundColor: '#244778' },
  tabText: { color: '#FFF', fontWeight: '700' },
  pair: { justifyContent: 'space-between' },
  photoCard: { width: '49%', aspectRatio: 1, marginBottom: 8, borderRadius: 14, overflow: 'hidden', backgroundColor: '#122033', borderWidth: 1, borderColor: '#304B6A' },
  overlay: { position: 'absolute', left: 7, right: 7, bottom: 7, padding: 7, borderRadius: 8, backgroundColor: 'rgba(6,18,31,.88)' },
  overlayText: { color: '#FFF', fontSize: 12, fontWeight: '800' },
  item: { backgroundColor: '#122033', borderRadius: 14, borderWidth: 1, borderColor: '#2B3E56', padding: 14, marginBottom: 10 },
  itemTitle: { color: '#FFF', fontSize: 16, fontWeight: '800' },
  feedback: { alignItems: 'center', justifyContent: 'center', padding: 16 },
  feedbackText: { color: '#AFBED0', paddingVertical: 16 },
  action: { color: '#BFD5EA', fontWeight: '700' },
  viewer: { flex: 1, backgroundColor: '#02070D' },
  viewerHeader: { minHeight: 60, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: '#26384E' },
  close: { width: 64, alignItems: 'center', justifyContent: 'center' },
  closeSpacer: { width: 64 },
  viewerTitle: { flex: 1, color: '#FFF', textAlign: 'center', fontWeight: '800' },
});
