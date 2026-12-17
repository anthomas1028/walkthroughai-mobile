import { palette } from "../constants/workspace";
import { WorkspaceScreen } from "../components/WorkspaceScreen";
import { PhotoReviewQueue, reviewReasons } from '../components/PhotoReviewQueue';
import { PartPhotoStrip } from '../components/PartPhotoStrip';
import { ReportCatalogLookup } from '../components/ReportCatalogLookup';
import { ReferenceOverview, WalkthroughReferences } from '../components/WalkthroughReferences';
import { referenceCounts, referenceMatch } from '../lib/cross-reference-status';
import { CrossReferenceReview } from '../components/CrossReferenceReview';
import { FastenalPart } from '../components/FastenalPart';
import { savedParts, type PartPhoto, type SourcingPart } from '../lib/part-photos';
import { SourcingItemEditor } from '../components/SourcingItemEditor';
import { useAuth } from "../contexts/AuthContext";
import { PhotoExport } from "../components/PhotoExport";
import { useBackTo } from '../lib/back-navigation';
import { createPolishedStyles } from "../lib/polished-styles";
import { isScanReference } from "../lib/capture-scans";
import { ScannedBarcodes } from "../components/ScannedBarcodes";
import type { BarcodeScan } from "../lib/barcode-scans";
import { BarcodeSummary, type BarcodeEvidence } from "../components/BarcodeSummary";
import { savedPhotoGroups, type SavedOriginal } from "../lib/source-photos";
import { PhotoNavigation } from "../components/PhotoNavigation";
import { UI } from "../constants/design";
import { SourcingSummary } from "../components/SourcingSummary";
import { SavedSourcing } from "../lib/sourcing";
import { downloadInBrowser } from "../lib/download";
import { Alert } from "../lib/alerts";
import { Ionicons } from "@expo/vector-icons";
import * as FileSystem from "expo-file-system/legacy";
import { router, useLocalSearchParams } from "expo-router";
import * as Sharing from "expo-sharing";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,

  Image,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { API_BASE_URL, apiFetch } from "../lib/api";

type WalkthroughItem = {
  part?: SourcingPart;
  fastenal_match?: SourcingPart["fastenal_match"];
  scanned_barcodes?: BarcodeScan[];
  barcode_evidence?: BarcodeEvidence | null;
  retake_evidence?: { photo: string; photo_url?: string | null }[];
  customer_part_number?: string | null;
  fastenal_part_number?: string | null;
  sourcing_recommendation?: SavedSourcing | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  review_history?: Array<{ at: string; by: string; event: string }>;
  id: number;
  walkthrough_id: number;
  item_number: number;
  photo: string | null;
  photo_url?: string | null;
  location: string | null;
  vendor: string | null;
  manufacturer: string | null;
  manufacturer_part_number: string | null;
  vendor_part_number: string | null;
  part_number: string | null;
  description: string | null;
  size_specification: string | null;
  package_quantity: string | null;
  label_text: string | null;
  confidence: number;
  review_needed: boolean;
  notes: string | null;
  was_edited: boolean;
  is_confirmed: boolean;
  created_at: string;
};

type Walkthrough = {
  source_photos_pending?: boolean;
  sourcing_parts?: SourcingPart[];
  is_read_only?: boolean;
  id: number;
  customer_id: number;
  customer_name: string;
  status: string;
  item_count: number;
  photo_count: number;
  workbook_file: string | null;
  download_url: string | null;
  email_requested: boolean;
  email_sent: boolean;
  recipient_email: string | null;
  completed_at: string;
  items: WalkthroughItem[];
};

type WalkthroughResponse = {
  success: boolean;
  walkthrough?: Walkthrough;
  error?: string;
};

type LocationGroup = {
  name: string;
  items: WalkthroughItem[];
  photoCount: number;
};

type PhotoViewer = {
  uri: string;
  label: string;
};

type MetricView = "photos" | "areas" | "vendors" | "cross-references" | null;

type VendorGroup = {
  name: string;
  items: WalkthroughItem[];
};

function parseBackendDate(value: string): Date {
  const cleanedValue = value.trim();
  const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(cleanedValue);
  return new Date(hasTimezone ? cleanedValue : `${cleanedValue}Z`);
}

function formatDate(value: string): string {
  const parsedDate = parseBackendDate(value);
  if (Number.isNaN(parsedDate.getTime())) return value;
  return parsedDate.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function plural(value: number, singular: string, pluralValue?: string): string {
  return `${value} ${value === 1 ? singular : pluralValue || `${singular}s`}`;
}

function displayPartNumber(item: WalkthroughItem): string {
  return (
    item.manufacturer_part_number ||
    item.vendor_part_number ||
    item.part_number ||
    ""
  );
}

function itemPhotos(item: WalkthroughItem): PartPhoto[] {
  if (item.part) return item.part.photos;
  const sources: PartPhoto[] = [];
  if (item.photo && item.photo_url && !isScanReference(item.photo)) {
    sources.push({ name: item.photo.split(',')[0].trim(), uri: item.photo_url, item_id: item.id });
  }
  for (const photo of item.retake_evidence || []) {
    if (photo.photo_url) sources.push({ name: photo.photo, uri: photo.photo_url, item_id: item.id });
  }
  return sources;
}

function itemTitle(item: WalkthroughItem): string {
  return item.description || displayPartNumber(item) || "Inventory Item";
}

function formatConfidence(value: number): string {
  const normalized = value > 1 ? value / 100 : value;
  return `${Math.round(Math.max(0, Math.min(1, normalized)) * 100)}%`;
}

function DetailRow({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null;
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text selectable style={styles.detailValue}>{value}</Text>
    </View>
  );
}

export default function WalkthroughDetailScreen() {
  const { session } = useAuth();
  const goBack = useBackTo('history');
  const params = useLocalSearchParams<{ walkthroughId?: string; section?: string; itemId?: string; photoName?: string; customerName?: string }>();
  const walkthroughId = Number(params.walkthroughId || 0);
  const fallbackCustomer = typeof params.customerName === "string" ? params.customerName : "Customer";
  const { width: windowWidth, height: windowHeight, fontScale } = useWindowDimensions();
  const wideReport = windowWidth >= 760 && fontScale <= 1.2;
  const safeAreaInsets = useSafeAreaInsets();
  const [viewerSize, setViewerSize] = useState({ width: windowWidth, height: Math.max(windowHeight - 120, 320) });
  const { width: viewerWidth, height: viewerHeight } = viewerSize;

  const [walkthrough, setWalkthrough] = useState<Walkthrough | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [selectedLocation, setSelectedLocation] = useState<string | null>(null);
  const [selectedMetricView, setSelectedMetricView] = useState<MetricView>(params.section === "cross-references" ? "cross-references" : null);
  const [selectedVendor, setSelectedVendor] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState<WalkthroughItem | null>(null);
  const [photoViewer, setPhotoViewer] = useState<PhotoViewer | null>(null);

  const photoViewerScrollRef = useRef<ScrollView>(null);
  const lastPhotoViewerTapTime = useRef(0);
  const photoViewerIsZoomed = useRef(false);
  const [itemGallery, setItemGallery] = useState<{title: string; photos: PhotoViewer[]} | null>(null);
  const inventory = useMemo(() => savedParts(walkthrough?.items || [], walkthrough?.sourcing_parts), [walkthrough]);

  const reviewItems = useMemo(() => inventory.filter(item => reviewReasons(item).length > 0), [inventory]);
  const counts = useMemo(() => referenceCounts(inventory), [inventory]);
  useEffect(() => {
    setSelectedMetricView(params.section === "cross-references" ? "cross-references" : null);
    setSelectedLocation(null);
    setSelectedVendor(null);
  }, [walkthroughId, params.section]);

  const loadWalkthrough = useCallback(async (showLoading = true) => {
    if (!walkthroughId) {
      Alert.alert("Walkthrough unavailable", "The selected walkthrough could not be identified.");
      setIsLoading(false);
      return;
    }
    if (showLoading) setIsLoading(true);
    try {
      const response = await apiFetch(`${API_BASE_URL}/api/walkthroughs/${walkthroughId}`);
      const text = await response.text();
      let data: WalkthroughResponse;
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error("WalkthroughAI received an unexpected response.");
      }
      if (!response.ok || !data.success || !data.walkthrough) {
        throw new Error(data.error || "WalkthroughAI couldn’t load this walkthrough.");
      }
      setWalkthrough(data.walkthrough);
    } catch (error) {
      Alert.alert(
        "Unable to load walkthrough",
        error instanceof Error ? error.message : "WalkthroughAI couldn’t load this walkthrough."
      );
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [walkthroughId]);

  useEffect(() => {
    void loadWalkthrough();
  }, [loadWalkthrough]);

  const openedSource = useRef("");
  useEffect(() => {
    if (!params.itemId || walkthrough?.id !== walkthroughId) return;
    const key = JSON.stringify([walkthroughId, params.itemId, params.photoName]);
    if (openedSource.current === key) return;
    const id = Number(params.itemId);
    const raw = walkthrough.items.find(row => row.id === id);
    if (!raw) return;
    const item = inventory.find(row => row.id === id || row.part?.item_ids.includes(id)) || raw;
    const sources = itemPhotos(item);
    const source = sources.find(photo => photo.item_id === id && (!params.photoName || photo.name === params.photoName));
    if (!source?.uri) return;
    openedSource.current = key;
    setSelectedItem(item);
    showItemPhoto(item, source);
  }, [params.itemId, params.photoName, walkthrough, walkthroughId, inventory]);

  const locationGroups = useMemo<LocationGroup[]>(() => {
    const map = new Map<string, WalkthroughItem[]>();
    for (const item of inventory) {
      const location = item.location?.trim() || "Unassigned";
      map.set(location, [...(map.get(location) || []), item]);
    }
    return Array.from(map.entries())
      .map(([name, items]) => ({
        name,
        items,
        photoCount: new Set(items.flatMap(item => itemPhotos(item).map(photo => photo.name))).size,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [inventory]);

  const [visibleCount, setVisibleCount] = useState(40);
  useEffect(() => setVisibleCount(40), [selectedLocation, selectedVendor]);
  const visibleItems = useMemo(() => {
    if (!walkthrough) return [];
    if (selectedLocation === "__INCOMPLETE__") return reviewItems;
    if (selectedLocation === "__ALL__") return inventory;
    if (!selectedLocation) return [];
    return inventory.filter(
      (item) => (item.location?.trim() || "Unassigned") === selectedLocation
    );
  }, [selectedLocation, walkthrough, inventory, reviewItems]);

  const [photoInventory, setPhotoInventory] = useState<{ id: number; photos: SavedOriginal[] } | null>(null);
  const [photoListError, setPhotoListError] = useState("");
  const [photoListAttempt, setPhotoListAttempt] = useState(0);
  const showingPhotos = selectedMetricView === "photos" || (!!photoViewer && !itemGallery);
  const fetchOriginals = useCallback(async () => {
    const response = await apiFetch(API_BASE_URL + "/api/walkthroughs/" + walkthroughId + "/photos");
    if (!response.ok) throw new Error("Could not load the complete photo list.");
    const data = await response.json();
    if (!Array.isArray(data.photos)) throw new Error("Could not load the complete photo list.");
    return data.photos as SavedOriginal[];
  }, [walkthroughId]);
  useEffect(() => {
    if (!showingPhotos || walkthrough?.id !== walkthroughId) return;
    let active = true;
    setPhotoListError("");
    void fetchOriginals().then(photos => {
      if (active) setPhotoInventory({ id: walkthroughId, photos });
    }).catch(() => {
      if (active) setPhotoListError("The complete photo list is unavailable.");
    });
    return () => { active = false; };
  }, [showingPhotos, walkthrough?.id, walkthroughId, fetchOriginals, photoListAttempt]);
  const originals = photoInventory?.id === walkthroughId ? photoInventory.photos : undefined;
  const photoGroups = useMemo(() => savedPhotoGroups(walkthrough?.items || [], originals || []), [walkthrough, originals]);

  const vendorGroups = useMemo<VendorGroup[]>(() => {
    const map = new Map<string, WalkthroughItem[]>();

    for (const item of inventory) {
      const vendorName = item.vendor?.trim();
      if (!vendorName) continue;
      map.set(vendorName, [...(map.get(vendorName) || []), item]);
    }

    return Array.from(map.entries())
      .map(([name, items]) => ({ name, items }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [inventory]);

  const vendorCount = vendorGroups.length;

  const selectedVendorItems = useMemo(() => {
    if (!selectedVendor) return [];
    return vendorGroups.find((group) => group.name === selectedVendor)?.items || [];
  }, [selectedVendor, vendorGroups]);

  async function downloadAndShareWorkbook() {
    if (!walkthrough || isSharing) return;
    setIsSharing(true);
    try {
      // Editing/re-exporting can replace the old workbook and invalidate cached links.
      const refresh = await apiFetch(`${API_BASE_URL}/api/walkthroughs/${walkthrough.id}`);
      const refreshed: WalkthroughResponse = await refresh.json();
      if (!refresh.ok || !refreshed.success || !refreshed.walkthrough) {
        throw new Error(refreshed.error || `Could not refresh report (${refresh.status}). Please try again.`);
      }
      const latest = refreshed.walkthrough;
      setWalkthrough(latest);
      if (!latest.download_url || !latest.workbook_file) throw new Error("This report does not have a saved workbook yet.");
      if (await downloadInBrowser(latest.download_url, latest.workbook_file)) return;
      if (!(await Sharing.isAvailableAsync())) {
        throw new Error("Sharing is not available on this device.");
      }
      const safeName = latest.workbook_file.replace(/[^a-zA-Z0-9._-]/g, "_");
      const localFileUri = `${FileSystem.cacheDirectory}${safeName}`;
      const result = await FileSystem.downloadAsync(latest.download_url, localFileUri);
      if (result.status < 200 || result.status >= 300) {
        await FileSystem.deleteAsync(localFileUri, { idempotent: true }).catch(() => {});
        throw new Error(result.status === 404 ? "The saved workbook is missing from the server. Your report items are still saved. (HTTP 404)" : result.status === 403 ? "The report download link was rejected. Please reopen the report and try again. (HTTP 403)" : `The workbook server returned HTTP ${result.status}. Please try again.`);
      }
      await Sharing.shareAsync(result.uri, {
        dialogTitle: "Share Walkthrough Workbook",
        mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        UTI: "org.openxmlformats.spreadsheetml.sheet",
      });
    } catch (error) {
      Alert.alert(
        "Unable to share workbook",
        error instanceof Error ? error.message : "The workbook could not be shared."
      );
    } finally {
      setIsSharing(false);
    }
  }

  function openSourcePhoto(item: Pick<WalkthroughItem, "photo" | "photo_url" | "location">) {
    if (!item.photo_url) {
      Alert.alert("Source photo unavailable", "A saved source-photo link was not returned for this item.");
      return;
    }

    const nextPhotoViewer: PhotoViewer = {
      uri: item.photo_url,
      label: `${item.location?.trim() || "Unassigned"} · ${item.photo || "Source Photo"}`,
    };

    lastPhotoViewerTapTime.current = 0;
    photoViewerIsZoomed.current = false;

    setItemGallery(null);
    setPhotoViewer(nextPhotoViewer);
  }

  function showItemPhoto(item: WalkthroughItem, source: PartPhoto) {
    const photos = itemPhotos(item).flatMap(photo => photo.uri ? [{ uri: photo.uri, label: photo.name }] : []);
    const selected = photos.find(photo => photo.uri === source.uri);
    if (!selected) return;
    setItemGallery({ title: displayPartNumber(item) || itemTitle(item), photos });
    lastPhotoViewerTapTime.current = 0;
    photoViewerIsZoomed.current = false;
    setPhotoViewer(selected);
  }

  function closePhotoViewer() {
    setItemGallery(null);
    setPhotoViewer(null);
    lastPhotoViewerTapTime.current = 0;
    photoViewerIsZoomed.current = false;
  }

  function handlePhotoViewerTap() {
    const now = Date.now();
    const elapsed = now - lastPhotoViewerTapTime.current;
    lastPhotoViewerTapTime.current = now;
    if (elapsed <= 0 || elapsed > 320) return;
    lastPhotoViewerTapTime.current = 0;
    const shouldZoomIn = !photoViewerIsZoomed.current;
    const zoomScale = shouldZoomIn ? 2.5 : 1;
    const targetWidth = viewerWidth / zoomScale;
    const targetHeight = viewerHeight / zoomScale;
    photoViewerScrollRef.current?.scrollResponderZoomTo({
      x: shouldZoomIn ? (viewerWidth - targetWidth) / 2 : 0,
      y: shouldZoomIn ? (viewerHeight - targetHeight) / 2 : 0,
      width: targetWidth,
      height: targetHeight,
      animated: true,
    });
    photoViewerIsZoomed.current = shouldZoomIn;
  }

  const customerName = walkthrough?.customer_name || fallbackCustomer;
  const showingParts = selectedLocation !== null;
  const showingVendorItems = selectedMetricView === "vendors" && selectedVendor !== null;
  const showingMetricView = selectedMetricView !== null;

  const screenTitle = showingParts
    ? selectedLocation === "__ALL__"
      ? "All Inventory"
      : selectedLocation === "__INCOMPLETE__" ? "Flagged lines" : selectedLocation
    : showingVendorItems
      ? selectedVendor || "Vendor"
      : selectedMetricView === "photos"
        ? "Photos"
        : selectedMetricView === "areas"
          ? "Areas"
          : selectedMetricView === "vendors"
            ? "Vendors"
            : selectedMetricView === "cross-references" ? "Fastenal cross-references" : "Walkthrough Report";

  const headerSubtitle = showingParts || showingMetricView
    ? customerName
    : walkthrough
      ? `Walkthrough #${walkthrough.id}`
      : fallbackCustomer;

  function handleBackPress() {
    if (showingParts) {
      setSelectedLocation(null);
      return;
    }

    if (selectedVendor) {
      setSelectedVendor(null);
      return;
    }

    if (showingMetricView) {
      setSelectedMetricView(null);
      return;
    }

    goBack();
  }

  return (
    <WorkspaceScreen style={styles.safeArea}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button" accessibilityLabel="Go back"
            onPress={handleBackPress}
            style={({ pressed }) => [styles.backButton, pressed && styles.buttonPressed]}
          >
            <Ionicons name="chevron-back" size={24} color={palette.link} />
          </Pressable>
          <View style={styles.headerText}>
            <Text numberOfLines={2} style={styles.title}>{screenTitle}</Text>
            <Text numberOfLines={1} style={styles.subtitle}>{headerSubtitle}</Text>
          </View>
        </View>

        {isLoading ? (
          <View style={styles.center}>
            <ActivityIndicator color={palette.link} size="large" />
            <Text style={styles.loadingText}>Loading walkthrough…</Text>
          </View>
        ) : walkthrough ? (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.content}
            refreshControl={
              <RefreshControl
                refreshing={isRefreshing}
                tintColor={palette.blue}
                onRefresh={() => {
                  setIsRefreshing(true);
                  void loadWalkthrough(false);
                }}
              />
            }
          >
            {walkthrough.source_photos_pending && (
              <Text accessibilityRole="alert" style={styles.loadingText}>
                Original photos are still pending. Finish saving from the review screen before sharing the report.
              </Text>
            )}
            {!showingParts && !showingMetricView ? (
              <>
                <View style={styles.reportHero}>
                  <View style={styles.reportHeroTop}>
                    <View style={styles.reportHeroText}>
                      <Text style={styles.reportEyebrow}>INVENTORY WALKTHROUGH</Text>
                      <Text style={styles.reportCustomer}>{customerName}</Text>
                      <Text style={styles.reportMeta}>
                        Walkthrough #{walkthrough.id} · {formatDate(walkthrough.completed_at)}
                      </Text>
                    </View>
                    <View style={styles.completedBadge}>
                      <Text style={styles.completedBadgeText}>{walkthrough.source_photos_pending ? "Photos pending" : "Completed"}</Text>
                    </View>
                  </View>
                </View>

                <View style={[styles.exportCard, wideReport && styles.exportWide]}>
                  <Pressable
                    accessibilityRole="button"
                    disabled={isSharing || !walkthrough.download_url}
                    onPress={downloadAndShareWorkbook}
                    style={({ pressed }) => [
                      styles.shareButton,
                      wideReport && styles.shareButtonWide,
                      pressed && styles.buttonPressed,
                      (isSharing || !walkthrough.download_url) && styles.disabled,
                    ]}
                  >
                    {isSharing ? (
                      <ActivityIndicator color={palette.paper} />
                    ) : (
                      <>
                        <Ionicons name="document-text-outline" size={20} color={palette.paper} />
                        <Text style={styles.shareButtonText}>{Platform.OS === "web" ? "Download Excel" : "Open Excel report"}</Text>
                      </>
                    )}
                  </Pressable>
                  <View style={styles.exportStatusRow}>
                    <Ionicons
                      name={walkthrough.email_sent ? "mail-outline" : "mail-unread-outline"}
                      size={17}
                      color={walkthrough.email_sent ? palette.success : palette.muted}
                    />
                    <Text style={styles.exportStatusText}>
                      {walkthrough.email_sent
                        ? `Emailed${walkthrough.recipient_email ? ` to ${walkthrough.recipient_email}` : ""}`
                        : "Not emailed"}
                    </Text>
                  </View>
                </View>

                <ReferenceOverview counts={counts} onOpen={() => setSelectedMetricView("cross-references")} />
                <View style={styles.statGrid}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="View all inventory parts"
                    onPress={() => setSelectedLocation("__ALL__")}
                    style={({ pressed }) => [styles.statCard, wideReport && styles.statWide, pressed && styles.statCardPressed]}
                  >
                    <View style={styles.statCardTop}>
                      <Ionicons name="cube-outline" size={21} color={palette.link} />
                      <Ionicons name="chevron-forward" size={17} color={palette.muted} />
                    </View>
                    <Text style={styles.statValue}>{inventory.length}</Text>
                    <Text style={styles.statLabel}>Parts</Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="View walkthrough photos"
                    onPress={() => setSelectedMetricView("photos")}
                    style={({ pressed }) => [styles.statCard, wideReport && styles.statWide, pressed && styles.statCardPressed]}
                  >
                    <View style={styles.statCardTop}>
                      <Ionicons name="images-outline" size={21} color={palette.link} />
                      <Ionicons name="chevron-forward" size={17} color={palette.muted} />
                    </View>
                    <Text style={styles.statValue}>{originals ? photoGroups.length : walkthrough.photo_count}</Text>
                    <Text style={styles.statLabel}>Photos</Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="View inventory areas"
                    onPress={() => setSelectedMetricView("areas")}
                    style={({ pressed }) => [styles.statCard, wideReport && styles.statWide, pressed && styles.statCardPressed]}
                  >
                    <View style={styles.statCardTop}>
                      <Ionicons name="location-outline" size={21} color={palette.link} />
                      <Ionicons name="chevron-forward" size={17} color={palette.muted} />
                    </View>
                    <Text style={styles.statValue}>{locationGroups.length}</Text>
                    <Text style={styles.statLabel}>Areas</Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="View vendors"
                    onPress={() => setSelectedMetricView("vendors")}
                    style={({ pressed }) => [styles.statCard, wideReport && styles.statWide, pressed && styles.statCardPressed]}
                  >
                    <View style={styles.statCardTop}>
                      <Ionicons name="business-outline" size={21} color={palette.link} />
                      <Ionicons name="chevron-forward" size={17} color={palette.muted} />
                    </View>
                    <Text style={styles.statValue}>{vendorCount}</Text>
                    <Text style={styles.statLabel}>Vendors</Text>
                  </Pressable>
                </View>

                <Text style={styles.sectionTitle}>Inventory by Area</Text>
                <View style={styles.locationList}>
                  {locationGroups.map((group) => (
                    <Pressable accessibilityRole="button"
                      key={group.name}
                      onPress={() => setSelectedLocation(group.name)}
                      style={({ pressed }) => [styles.locationRow, pressed && styles.buttonPressed]}
                    >
                      <View style={styles.locationIcon}>
                        <Ionicons name="location-outline" size={21} color={palette.link} />
                      </View>
                      <View style={styles.navigationText}>
                        <Text style={styles.navigationTitle}>{group.name}</Text>
                        <Text style={styles.navigationMeta}>
                          {plural(group.items.length, "part")} · {plural(group.photoCount, "photo")}
                        </Text>
                      </View>
                      <Ionicons name="chevron-forward" size={22} color={palette.link} />
                    </Pressable>
                  ))}
                </View>

                <Text style={[styles.sectionTitle, styles.sectionTitleSpaced]}>All Inventory</Text>
                <Pressable accessibilityRole="button"
                  onPress={() => setSelectedLocation("__ALL__")}
                  style={({ pressed }) => [styles.navigationCard, pressed && styles.buttonPressed]}
                >
                  <View style={styles.navigationIconPrimary}>
                    <Ionicons name="list" size={22} color={palette.paper} />
                  </View>
                  <View style={styles.navigationText}>
                    <Text style={styles.navigationTitle}>Complete Parts List</Text>
                    <Text style={styles.navigationMeta}>
                      {plural(inventory.length, "part")} across {plural(locationGroups.length, "area")}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={22} color={palette.link} />
                </Pressable>

                {reviewItems.length > 0 && (
                  <Pressable accessibilityRole="button" style={styles.navigationCard} onPress={() => setSelectedLocation("__INCOMPLETE__")}>
                    <View style={styles.navigationText}>
                      <Text style={styles.navigationTitle}>Review flagged lines ({reviewItems.length})</Text>
                      <Text style={styles.navigationMeta}>Check missing fields and possible duplicates by source photo.</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={22} color={palette.link} />
                  </Pressable>
                )}

              </>
            ) : selectedMetricView === "cross-references" ? (
              <>
                {walkthrough?.is_read_only === false && <ReportCatalogLookup key={walkthroughId} walkthroughId={walkthroughId} refresh={()=>void loadWalkthrough(false)} />}
                <WalkthroughReferences items={inventory} counts={counts} onOpen={setSelectedItem} />
              </>
            ) : selectedMetricView === "photos" ? (
              <>
                <View style={styles.metricSummary}>
                  <Text style={styles.metricSummaryValue}>{originals ? photoGroups.length : walkthrough.photo_count}</Text>
                  <View style={styles.metricSummaryText}>
                    <Text style={styles.metricSummaryTitle}>Source Photos</Text>
                    <Text style={styles.metricSummaryMeta}>
                      Tap a photo to open the original walkthrough image.
                    </Text>
                  </View>
                </View>

                <PhotoExport resumeScope={session ? `saved:${session.user.id}:${walkthrough.id}` : undefined} archiveName={walkthrough.customer_name + " walkthrough " + walkthrough.id} photos={fetchOriginals} />
                {photoListError ? (
                  <Pressable accessibilityRole="button" onPress={() => setPhotoListAttempt(n => n + 1)} style={styles.metricRow}>
                    <Text style={styles.navigationMeta}>{photoListError} Tap to retry.</Text>
                  </Pressable>
                ) : !originals ? <ActivityIndicator accessibilityLabel="Loading all saved photos" /> : null}
                <View style={styles.metricList}>
                  {photoGroups.map(group => (
                    <Pressable
                      key={group.name}
                      accessibilityRole="button"
                      accessibilityLabel={`Open ${group.title}, ${group.area}`}
                      disabled={!group.uri}
                      onPress={() => openSourcePhoto({ photo: group.name, photo_url: group.uri, location: group.area })}
                      style={({ pressed }) => [
                        styles.metricRow,
                        !group.uri && styles.disabled,
                        pressed && group.uri && styles.buttonPressed,
                      ]}
                    >
                      <View style={styles.metricIcon}>
                        <Ionicons name="image-outline" size={21} color={palette.link} />
                      </View>
                      <View style={styles.navigationText}>
                        <Text numberOfLines={1} style={styles.navigationTitle}>{group.title}</Text>
                        <Text style={styles.navigationMeta}>
                          {group.itemCount ? plural(group.itemCount, "part") : "No saved parts"} · {group.area}
                        </Text>
                      </View>
                      <Ionicons name="expand-outline" size={20} color={palette.link} />
                    </Pressable>
                  ))}
                </View>
              </>
            ) : selectedMetricView === "areas" ? (
              <>
                <View style={styles.metricSummary}>
                  <Text style={styles.metricSummaryValue}>{locationGroups.length}</Text>
                  <View style={styles.metricSummaryText}>
                    <Text style={styles.metricSummaryTitle}>Inventory Areas</Text>
                    <Text style={styles.metricSummaryMeta}>
                      Choose an area to view its inventory.
                    </Text>
                  </View>
                </View>

                <View style={styles.locationList}>
                  {locationGroups.map((group) => (
                    <Pressable accessibilityRole="button"
                      key={group.name}
                      onPress={() => {
                        setSelectedMetricView(null);
                        setSelectedLocation(group.name);
                      }}
                      style={({ pressed }) => [styles.locationRow, pressed && styles.buttonPressed]}
                    >
                      <View style={styles.locationIcon}>
                        <Ionicons name="location-outline" size={21} color={palette.link} />
                      </View>
                      <View style={styles.navigationText}>
                        <Text style={styles.navigationTitle}>{group.name}</Text>
                        <Text style={styles.navigationMeta}>
                          {plural(group.items.length, "part")} · {plural(group.photoCount, "photo")}
                        </Text>
                      </View>
                      <Ionicons name="chevron-forward" size={22} color={palette.link} />
                    </Pressable>
                  ))}
                </View>
              </>
            ) : selectedMetricView === "vendors" && !selectedVendor ? (
              <>
                <View style={styles.metricSummary}>
                  <Text style={styles.metricSummaryValue}>{vendorCount}</Text>
                  <View style={styles.metricSummaryText}>
                    <Text style={styles.metricSummaryTitle}>Vendors</Text>
                    <Text style={styles.metricSummaryMeta}>
                      Choose a vendor to view the parts found in this walkthrough.
                    </Text>
                  </View>
                </View>

                {vendorGroups.length ? (
                  <View style={styles.metricList}>
                    {vendorGroups.map((group) => (
                      <Pressable accessibilityRole="button"
                        key={group.name}
                        onPress={() => setSelectedVendor(group.name)}
                        style={({ pressed }) => [styles.metricRow, pressed && styles.buttonPressed]}
                      >
                        <View style={styles.metricIcon}>
                          <Ionicons name="business-outline" size={21} color={palette.link} />
                        </View>
                        <View style={styles.navigationText}>
                          <Text style={styles.navigationTitle}>{group.name}</Text>
                          <Text style={styles.navigationMeta}>{plural(group.items.length, "part")}</Text>
                        </View>
                        <Ionicons name="chevron-forward" size={22} color={palette.link} />
                      </Pressable>
                    ))}
                  </View>
                ) : (
                  <View style={styles.emptyMetricCard}>
                    <Ionicons name="business-outline" size={28} color={palette.muted} />
                    <Text style={styles.emptyMetricTitle}>No vendor names identified</Text>
                    <Text style={styles.emptyMetricText}>
                      Parts without a vendor are still available in All Inventory.
                    </Text>
                  </View>
                )}
              </>
            ) : selectedLocation === "__INCOMPLETE__" ? (
              <PhotoReviewQueue items={reviewItems} inventory={inventory} originals={walkthrough.items} photosFor={itemPhotos} open={setSelectedItem} />
            ) : (
              <>
                <View style={styles.partsSummary}>
                  <Text style={styles.partsSummaryTitle}>
                    {selectedVendor
                      ? selectedVendor
                      : selectedLocation === "__ALL__"
                        ? "All Inventory"
                        : selectedLocation}
                  </Text>
                  <Text style={styles.partsSummaryMeta}>
                    {plural(
                      selectedVendor ? selectedVendorItems.length : visibleItems.length,
                      "part"
                    )} · {plural(
                      new Set(
                        (selectedVendor ? selectedVendorItems : visibleItems)
                          .flatMap(item => itemPhotos(item).map(photo => photo.name))
                      ).size,
                      "photo"
                    )}
                  </Text>
                </View>

                <View style={styles.partsList}>
                  {(selectedVendor ? selectedVendorItems : visibleItems).slice(0, visibleCount).map((item) => (
                    <View key={item.id} style={styles.partRow}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`View details for ${itemTitle(item)}`}
                        onPress={() => setSelectedItem(item)}
                        style={({ pressed }) => [styles.partMain, pressed && styles.partPressed]}
                      >
                        <View style={styles.partNumberBadge}>
                          <Text style={styles.partNumberBadgeText}>{item.item_number}</Text>
                        </View>
                        <View style={styles.partText}>
                          <Text numberOfLines={2} style={styles.partTitle}>{itemTitle(item)}</Text>
                          {displayPartNumber(item) ? (
                            <Text numberOfLines={1} style={styles.partNumber}>{displayPartNumber(item)}</Text>
                          ) : null}
                          <Text numberOfLines={1} style={styles.partMeta}>
                            {[item.scanned_barcodes?.[0]?.scan_order ? `Scan #${item.scanned_barcodes[0].scan_order}` : null,
                              item.scanned_barcodes?.[0]?.notes, item.vendor, item.size_specification].filter(Boolean).join(" · ") || "No additional details"}
                          </Text>
                        </View>
                        <Ionicons name="chevron-forward" size={20} color={palette.muted} />
                      </Pressable>

                      <FastenalPart match={referenceMatch(item)} />
                      {itemPhotos(item).length > 1
                        ? <PartPhotoStrip photos={itemPhotos(item)} onSelect={photo => showItemPhoto(item, photo)} />
                        : itemPhotos(item).map(photo => <Pressable key={photo.name} accessibilityRole="button"
                            accessibilityLabel={`View source photo for ${itemTitle(item)}`}
                            onPress={() => showItemPhoto(item, photo)} style={styles.photoButton}>
                            <Ionicons name="image-outline" size={22} color={palette.link} />
                            <Text style={styles.photoButtonText}>Photo</Text>
                          </Pressable>)}
                    </View>
                  ))}
                {(selectedVendor ? selectedVendorItems : visibleItems).length > visibleCount ? <Pressable accessibilityRole="button" onPress={() => setVisibleCount(count => count + 40)} style={{ padding: 18, backgroundColor: palette.tint, borderRadius: 12 }}><Text style={{ color: palette.link, textAlign: "center", fontWeight: "700" }}>Show 40 more products</Text></Pressable> : null}
</View>
              </>
            )}
          </ScrollView>
        ) : (
          <View style={styles.center}><Text style={styles.emptyText}>Walkthrough unavailable.</Text></View>
        )}
      </View>

      <Modal
        visible={!!selectedItem || !!photoViewer}
        animationType="fade"
        presentationStyle="fullScreen"
        onRequestClose={() => photoViewer ? closePhotoViewer() : setSelectedItem(null)}
      >
        {selectedItem && (
        <SafeAreaView style={[styles.modalSafeArea, photoViewer && { display: 'none' }]}>
          <View style={styles.modalHeader}>
            <Pressable accessibilityRole="button" onPress={() => setSelectedItem(null)} style={styles.closeButton}>
              <Text style={styles.closeButtonText}>Close</Text>
            </Pressable>
            <Text style={styles.modalTitle}>Part Details</Text>
            <View style={styles.headerSpacer} />
          </View>
          {selectedItem ? (
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.modalContent}>
              <Text style={styles.itemDetailTitle}>{itemTitle(selectedItem)}</Text>
              {displayPartNumber(selectedItem) ? (
                <Text style={styles.itemDetailPartNumber}>{displayPartNumber(selectedItem)}</Text>
              ) : null}

              {itemPhotos(selectedItem).length > 0 && <PartPhotoStrip photos={itemPhotos(selectedItem)}
                onSelect={photo => showItemPhoto(selectedItem, photo)} />}
              {walkthrough?.is_read_only === false && walkthrough.items.filter(row =>
                selectedItem.part ? selectedItem.part.item_ids.includes(row.id) : row.id === selectedItem.id
              ).map(row => <View key={row.id}>
                {(selectedItem.part?.item_ids.length || 0) > 1 && <Text style={styles.partMeta}>{row.photo}</Text>}
                <CrossReferenceReview item={row} match={row.fastenal_match} onResearched={() => void loadWalkthrough(false)}
                  onSaved={() => { setSelectedItem(null); void loadWalkthrough(false); }} />
                <SourcingItemEditor item={row} onSaved={() => { setSelectedItem(null); void loadWalkthrough(false); }} />
              </View>)}
              <SourcingSummary record={selectedItem.sourcing_recommendation} />
              <BarcodeSummary evidence={selectedItem.barcode_evidence} />
              <ScannedBarcodes scans={selectedItem.scanned_barcodes} />
              <View style={styles.detailsCard}>
                <DetailRow label="Location" value={selectedItem.location || "Unassigned"} />
                <DetailRow label="Vendor" value={selectedItem.vendor} />
                <DetailRow label="Manufacturer" value={selectedItem.manufacturer} />
                <DetailRow label="Manufacturer Part #" value={selectedItem.manufacturer_part_number} />
                <FastenalPart match={referenceMatch(selectedItem)} />
                <DetailRow label="Vendor Part #" value={selectedItem.vendor_part_number} />
                <DetailRow label="Observed Part # (unclassified)" value={selectedItem.part_number} />
                <DetailRow label="Customer Part #" value={selectedItem.customer_part_number} />
                {!selectedItem.part?.fastenal_match && <DetailRow label="Recorded Fastenal Item #" value={selectedItem.fastenal_part_number} />}



                <DetailRow label="Size / Specification" value={selectedItem.size_specification} />
                <DetailRow label="Package Quantity" value={selectedItem.package_quantity} />
                <DetailRow label="Notes" value={selectedItem.notes} />
              </View>

            </ScrollView>
          ) : null}
        </SafeAreaView>
        )}
        {photoViewer && (
        <View style={[styles.viewerSafeArea, { paddingBottom: safeAreaInsets.bottom }]}>
          <View style={[styles.viewerHeader, { minHeight: 68 + safeAreaInsets.top, paddingTop: safeAreaInsets.top }]}>
            <Pressable accessibilityRole="button" accessibilityLabel="Close source photo" onPress={closePhotoViewer} style={styles.viewerCloseButton}>
              <Text style={styles.viewerCloseText}>Close</Text>
            </Pressable>
            {photoViewer && <PhotoExport onDark photos={() => [{ uri: photoViewer.uri, name: photoViewer.label }]} />}
            <View style={styles.viewerTitleArea}>
              <Text numberOfLines={1} style={styles.viewerTitle}>{itemGallery?.title || photoViewer?.label || "Source Photo"}</Text>
              <Text style={styles.viewerHint}>Swipe photos · pinch to zoom</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Fit source photo to screen" style={styles.viewerCloseButton} onPress={() => {
              photoViewerScrollRef.current?.scrollResponderZoomTo({ x: 0, y: 0, width: viewerWidth, height: viewerHeight, animated: true });
              photoViewerIsZoomed.current = false;
            }}><Text style={styles.viewerCloseText}>Fit</Text></Pressable>
          </View>
          {photoViewer ? (
            <PhotoNavigation photos={itemGallery?.photos ?? photoGroups.filter(photo => !!photo.uri)} current={photoViewer} isZoomed={photoViewerIsZoomed} onSelect={photo => { lastPhotoViewerTapTime.current = 0; photoViewerIsZoomed.current = false; setPhotoViewer(photo); }}>
<ScrollView
              ref={photoViewerScrollRef}
              key={photoViewer.uri}
              onLayout={({ nativeEvent: { layout } }) => {
                if (layout.width > 0 && layout.height > 0) setViewerSize(current => current.width === layout.width && current.height === layout.height ? current : { width: layout.width, height: layout.height });
              }}
              style={styles.viewerScroll}
              contentContainerStyle={styles.viewerContent}
              centerContent
              minimumZoomScale={1}
              maximumZoomScale={5}
              onScroll={(event) => {
                const zoomScale = event.nativeEvent.zoomScale;
                if (typeof zoomScale === "number") photoViewerIsZoomed.current = zoomScale > 1.1;
              }}
              showsHorizontalScrollIndicator={false}
              showsVerticalScrollIndicator={false}
            >
              <Pressable accessibilityRole="button" onPress={handlePhotoViewerTap} style={{ width: viewerWidth, height: viewerHeight }}>
                <Image source={{ uri: photoViewer.uri }} resizeMode="contain" style={styles.viewerImage} />
              </Pressable>
            </ScrollView>
</PhotoNavigation>
          ) : null}
        </View>
        )}
      </Modal>
    </WorkspaceScreen>
  );
}

const styles = createPolishedStyles({
  safeArea: { flex: 1, backgroundColor: palette.canvas },
  container: { width: "100%", maxWidth: 1180, alignSelf: "center", flex: 1, paddingHorizontal: UI.screenPadding, paddingTop: 10 },
  header: { flexDirection: "row", alignItems: "center", marginBottom: 12 },
  backButton: { width: UI.navigationSize, minHeight: 48, borderRadius: UI.cardRadius, backgroundColor: palette.tint, borderWidth: 1, borderColor: palette.line, alignItems: "center", justifyContent: "center", marginRight: 13 },
  headerText: {minWidth: 0,  flex: 1 },
  title: {flexShrink: 1,  color: palette.ink, fontSize: UI.pageTitle, fontWeight: "800" },
  subtitle: { color: palette.muted, fontSize: 14, marginTop: 3 },
  content: { paddingBottom: 72 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  loadingText: { color: palette.muted, marginTop: 12 },
  emptyText: { color: palette.muted },
  summaryCard: { backgroundColor: palette.paper, borderRadius: UI.cardRadius, borderWidth: 1, borderColor: palette.line, padding: UI.cardPadding, marginBottom: 22 },
  summaryTopRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" },
  summaryTitleWrap: { flex: 1, paddingRight: 12 },
  summaryTitle: { color: palette.ink, fontSize: 20, fontWeight: "800" },
  summaryDate: { color: palette.muted, fontSize: 13, marginTop: 5 },
  completedBadge: { backgroundColor: palette.successBg, borderWidth: 1, borderColor: palette.successLine, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 7 },
  completedBadgeText: { color: palette.success, fontSize: 12, fontWeight: "800" },
  summaryStats: { color: palette.link, fontSize: 14, fontWeight: "700", marginTop: 17 },
  emailStatusRow: { flexDirection: "row", alignItems: "center", gap: 7, marginTop: 8 },
  emailStatus: { color: palette.muted, fontSize: 12 },
  shareButton: { minHeight: UI.controlHeight, borderRadius: UI.cardRadius, backgroundColor: palette.blue, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  shareButtonText: { color: palette.paper, fontSize: 15, fontWeight: "800" },
  sectionTitle: { color: palette.ink, fontSize: 18, fontWeight: "800", marginBottom: 10 },
  navigationCard: { minHeight: 76, flexDirection: "row", alignItems: "center", borderRadius: UI.cardRadius, backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line, paddingHorizontal: 14, marginBottom: 18 },
  navigationIconPrimary: { width: 44, height: 44, borderRadius: 14, backgroundColor: palette.blue, alignItems: "center", justifyContent: "center", marginRight: 12 },
  navigationText: { flex: 1 },
  navigationTitle: { color: palette.ink, fontSize: 16, fontWeight: "800" },
  navigationMeta: { color: palette.muted, fontSize: 12, marginTop: 4 },
  locationList: { borderRadius: 18, backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line, overflow: "hidden" },
  locationRow: { minHeight: 68, flexDirection: "row", alignItems: "center", paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: palette.line },
  locationIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: palette.tint, alignItems: "center", justifyContent: "center", marginRight: 12 },
  partsSummary: { borderRadius: 17, backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line, padding: 15, marginBottom: 14 },
  partsSummaryTitle: { color: palette.ink, fontSize: 17, fontWeight: "800" },
  partsSummaryMeta: { color: palette.link, fontSize: 12, marginTop: 5 },
  partsList: { gap: 11 },
  partRow: { borderRadius: 17, backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line, overflow: "hidden" },
  partMain: { minHeight: 68, flexDirection: "row", alignItems: "center", padding: 13 },
  partPressed: { opacity: 0.78 },
  partNumberBadge: { width: 36, height: 36, borderRadius: 11, backgroundColor: palette.blue, alignItems: "center", justifyContent: "center", marginRight: 11 },
  partNumberBadgeText: { color: palette.paper, fontWeight: "800" },
  partText: { flex: 1, paddingRight: 8 },
  partTitle: { color: palette.ink, fontSize: 15, lineHeight: 20, fontWeight: "800" },
  partNumber: { color: palette.link, fontSize: 13, fontWeight: "700", marginTop: 4 },
  partMeta: { color: palette.muted, fontSize: 12, marginTop: 4 },
  photoButton: { minHeight: 46, borderTopWidth: 1, borderTopColor: palette.line, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, backgroundColor: palette.tint },
  photoButtonDisabled: { opacity: 0.6 },
  photoButtonText: { color: palette.link, fontSize: 13, fontWeight: "800" },
  photoButtonTextDisabled: { color: palette.muted },
  disabled: { opacity: 0.45 },
  buttonPressed: { opacity: 0.76, transform: [{ scale: 0.99 }] },
  modalSafeArea: { flex: 1, backgroundColor: palette.canvas },
  modalHeader: { minHeight: 62, flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderBottomColor: palette.line, paddingHorizontal: 16 },
  closeButton: { width: 72, minHeight: 40, justifyContent: "center" },
  closeButtonText: { color: palette.link, fontSize: 14, fontWeight: "700" },
  modalTitle: { flex: 1, color: palette.ink, fontSize: 17, fontWeight: "800", textAlign: "center" },
  headerSpacer: { width: 72 },
  modalContent: { padding: 20, paddingBottom: 40 },
  itemDetailTitle: { color: palette.ink, fontSize: UI.pageTitle, lineHeight: 30, fontWeight: "800" },
  itemDetailPartNumber: { color: palette.link, fontSize: 17, fontWeight: "700", marginTop: 7 },
  itemDetailStatusRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 14, marginBottom: 16 },
  confidenceBadge: { borderRadius: 999, backgroundColor: palette.paper, paddingHorizontal: 11, paddingVertical: 7 },
  confidenceText: { color: palette.success, fontSize: 12, fontWeight: "800" },
  confirmedText: { color: palette.success, fontSize: 12, fontWeight: "800" },
  detailsCard: { borderRadius: UI.cardRadius, backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line, padding: UI.cardPadding },
  detailRow: { marginBottom: 14 },
  detailLabel: { color: palette.muted, fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 4 },
  detailValue: { color: palette.ink, fontSize: 15, lineHeight: 21 },
  viewPhotoButton: { minHeight: UI.controlHeight, borderRadius: UI.cardRadius, backgroundColor: palette.blue, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 15 },
  viewPhotoButtonText: { color: palette.paper, fontSize: 15, fontWeight: "800" },
  reportHero: { backgroundColor: palette.paper, borderRadius: UI.cardRadius, borderWidth: 1, borderColor: palette.line, padding: UI.cardPadding, marginBottom: 12 },
  reportHeroTop: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" },
  reportHeroText: { flex: 1, paddingRight: 12 },
  reportEyebrow: { color: palette.link, fontSize: 12, fontWeight: "900", letterSpacing: 1.1, marginBottom: 6 },
  reportCustomer: { color: palette.ink, fontSize: 22, fontWeight: "900" },
  reportMeta: { color: palette.muted, fontSize: 12, marginTop: 6, lineHeight: 17 },
  statGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 },
  statWide: { flex: 1, minWidth: 0 },
  statCard: { width: "48%", minHeight: 68, borderRadius: UI.cardRadius, backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line, padding: UI.cardPadding, justifyContent: "space-between" },
  statCardPressed: { opacity: 0.78, transform: [{ scale: 0.985 }] },
  statCardTop: { position: "absolute", top: 12, right: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  statValue: { color: palette.ink, fontSize: UI.metricValue, lineHeight: 24, paddingRight: 40, fontWeight: "700", marginTop: 0 },
  statLabel: { color: palette.muted, fontSize: 12, fontWeight: "700", marginTop: 2 },
  sectionTitleSpaced: { marginTop: 20 },
  metricSummary: { flexDirection: "row", alignItems: "center", borderRadius: 18, backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line, padding: 16, marginBottom: 14 },
  metricSummaryValue: { minWidth: 54, color: palette.ink, fontSize: UI.metricValue, fontWeight: "900", marginRight: 14 },
  metricSummaryText: { flex: 1 },
  metricSummaryTitle: { color: palette.ink, fontSize: 17, fontWeight: "900" },
  metricSummaryMeta: { color: palette.muted, fontSize: 12, lineHeight: 17, marginTop: 4 },
  metricList: { gap: 10 },
  metricRow: { minHeight: 72, flexDirection: "row", alignItems: "center", borderRadius: 17, backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line, paddingHorizontal: 14 },
  metricIcon: { width: 42, height: 42, borderRadius: 13, backgroundColor: palette.tint, alignItems: "center", justifyContent: "center", marginRight: 12 },
  emptyMetricCard: { alignItems: "center", borderRadius: 18, backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line, padding: 24 },
  emptyMetricTitle: { color: palette.ink, fontSize: 15, fontWeight: "800", marginTop: 10 },
  emptyMetricText: { color: palette.muted, fontSize: 12, textAlign: "center", lineHeight: 18, marginTop: 5 },

  exportWide: { flexDirection: "row", alignItems: "center", gap: 16 },
  shareButtonWide: { minWidth: 200, paddingHorizontal: 20 },
  exportCard: { gap: 8, marginBottom: 16 },
  exportStatusRow: { flexShrink: 1, flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 2 },
  exportStatusText: { color: palette.muted, fontSize: 12, flexShrink: 1 },
  viewerSafeArea: { flex: 1, backgroundColor: "#02070D" },
  viewerHeader: { flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderBottomColor: "#26384E", paddingHorizontal: 14 },
  viewerCloseButton: { width: 70, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: "#17283C" },
  viewerCloseText: { color: "#BFD5EA", fontSize: 13, fontWeight: "900" },
  viewerTitleArea: { flex: 1, alignItems: "center", paddingHorizontal: 10 },
  viewerTitle: { color: "#FFFFFF", fontSize: 15, fontWeight: "900" },
  viewerHint: { color: "#AABBD0", fontSize: 12, marginTop: 2 },
  viewerSpacer: { width: 70 },
  viewerScroll: { flex: 1 },
  viewerContent: { flexGrow: 1, alignItems: "center", justifyContent: "center" },
  viewerImage: { width: "100%", height: "100%" },
});
