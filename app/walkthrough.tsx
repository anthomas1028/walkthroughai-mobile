import { palette } from "../constants/workspace";
import { WorkspaceScreen } from "../components/WorkspaceScreen";
import { pickPhotoZip, type PickedZip } from "../lib/pick-photo-zip";
import { describeZip, importPhotoZip } from "../lib/import-photo-zip";
import { PhotoExport } from "../components/PhotoExport";
import { useBackTo } from '../lib/back-navigation';
import { API_BASE_URL, apiFetch } from "../lib/api";
import { createPolishedStyles } from "../lib/polished-styles";
import { BarcodeScanner, type ScanLabelPhoto } from "../components/BarcodeScanner";
import { ScannedBarcodes } from "../components/ScannedBarcodes";
import { nextScanOrder, scanKey, type BarcodeScan } from "../lib/barcode-scans";
import { addAreaScan, captureLog, type CapturedScan } from "../lib/capture-scans";
import { saveCaptureDraft } from "../lib/capture-drafts";
import { UI } from "../constants/design";
import { useConnection } from "../hooks/use-connection";
import { useAuth } from "../contexts/AuthContext";
import { draftKey, restoreGroups, storeGroups, writeDraft } from "../lib/drafts";
import { Alert } from "../lib/alerts";
import { Ionicons } from "@expo/vector-icons";
import { CameraView } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActionSheetIOS,
  ActivityIndicator,
  type GestureResponderEvent,

  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  FlatList,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

type SelectedPhoto = {
  id: string;
  assetId?: string | null;
  uri: string;
  fileName: string;
  mimeType: string;
  location: string;
  width: number;
  height: number;
  fileSize: number;
};

type LocationGroup = {
  id: string;
  name: string;
  photos: SelectedPhoto[];
  scans?: CapturedScan[];
};

type PhotoViewer = {
  uri: string;
  label: string;
};

type AreaModalMode = "create" | "rename";

type AreaModalState = {
  visible: boolean;
  mode: AreaModalMode;
  groupId: string | null;
};

const MAX_WALKTHROUGH_PHOTOS = 500;

function createId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export default function WalkthroughPhotoScreen() {
  const goBack = useBackTo('customer');
  const { width: windowWidth, height: windowHeight, fontScale } = useWindowDimensions();
  const safeAreaInsets = useSafeAreaInsets();
  const photoViewerImageHeight = Math.max(windowHeight - 120, 320);

  const { customerId, customerName, customerEmail, contactName, teamSessionId, teamArea, resumeCapture } =
    useLocalSearchParams<{
      resumeCapture?: string;
      customerId?: string;
      customerName?: string;
      customerEmail?: string;
      teamSessionId?: string;
      teamArea?: string;
      contactName?: string;
    }>();

  const selectedCustomerName =
    typeof customerName === "string" && customerName.trim()
      ? customerName.trim()
      : "Selected Customer";

  const { session } = useAuth();
  const key = draftKey(session?.user.id || "", teamSessionId ? `team:${teamSessionId}` : String(customerId || ""));
  const [draftReady, setDraftReady] = useState(false);
  const [groups, setGroups] = useState<LocationGroup[]>(typeof teamArea === 'string' && teamArea.trim() ? [{id: 'team-area', name: teamArea.trim(), photos: []}] : []);
  const { connection } = useConnection();
  const [saveStatus, setSaveStatus] = useState<'saving' | 'saved' | 'error'>('saved');
  useEffect(() => {
    if (!session) return;
    let alive = true;
    setDraftReady(false);
    restoreGroups(key).then(saved => {
      if (!alive) return;
      if (resumeCapture) {
        if (resumeCapture === "items" && !saved?.some(group => group.photos.length || group.scans?.length)) {
          Alert.alert("Saved items unavailable", "This device has a shortcut to the walkthrough, but its photos and scans could not be found. Check History for a completed report or return to the device where you captured them.", [
            { text: "Go back", onPress: () => { if (alive) goBack(); } },
            { text: "Continue with empty capture", onPress: () => {
              if (!alive) return;
              if (saved?.length) setGroups(saved);
              setDraftReady(true);
            } },
          ]);
          return;
        }
        if (saved?.length) setGroups(saved);
        setDraftReady(true);
        return;
      }
      if (saved?.length) Alert.alert("Saved walkthrough", "Restore the photos and locations saved on this device?", [
        { text: "Discard draft", style: "destructive", onPress: () => { void writeDraft(key, null).then(() => { if (alive) setDraftReady(true); }).catch(() => Alert.alert("Could not clear draft", "Return to this walkthrough to retry.")); } },
        { text: "Restore draft", onPress: () => { setGroups(saved); setDraftReady(true); } },
      ]); else setDraftReady(true);
    }).catch(() => {
      if (!alive) return;
      setDraftReady(false);
      Alert.alert("Could not open the draft", "Your saved draft is protected. Go back and reopen this walkthrough to retry.");
    });
    return () => { alive = false; };
  }, [key, resumeCapture]);
  function indexDraft(saved: LocationGroup[]) {
    if (!session) return Promise.resolve();
    return saveCaptureDraft(session.user.id, {
      customerId: String(customerId || ''), customerName: selectedCustomerName,
      teamSessionId: typeof teamSessionId === 'string' ? teamSessionId : undefined,
      teamArea: typeof teamArea === 'string' ? teamArea : undefined,
      contactName: typeof contactName === 'string' ? contactName : '',
      photoCount: saved.reduce((count, group) => count + group.photos.length, 0),
      scanCount: saved.reduce((count, group) => count + (group.scans?.length || 0), 0),
    });
  }
  useEffect(() => {
    if (!draftReady || !session) return;
    let active = true;
    setSaveStatus('saving');
    storeGroups(key, groups).then(async saved => { if (active && saved) { await indexDraft(saved); if (active) setSaveStatus('saved'); } }).catch(() => {
      if (active) { setSaveStatus('error'); Alert.alert("Draft could not be saved", "Device storage is full or unavailable. Keep the app open until you finish."); }
    });
    return () => { active = false; };
  }, [groups, key, draftReady]);
  useEffect(() => {
    if (Platform.OS !== "web" || !groups.some(group => group.photos.length || group.scans?.length)) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn); return () => window.removeEventListener("beforeunload", warn);
  }, [groups]);
  const [areaModal, setAreaModal] = useState<AreaModalState>({
    visible: false,
    mode: "create",
    groupId: null,
  });
  const [knownAreas, setKnownAreas] = useState<string[]>([]);
  useEffect(() => {
    let active = true;
    setKnownAreas([]);
    if (customerId && areaModal.visible) {
      apiFetch(`${API_BASE_URL}/api/customers/${customerId}/dashboard`)
        .then(async response => response.ok ? (await response.json()).dashboard?.locations : [])
        .then(locations => {
          if (active && Array.isArray(locations)) setKnownAreas(locations.map(location => location.name).filter(name => typeof name === 'string' && name.trim() && !/^unassigned( area)?$/i.test(name)));
        }).catch(() => {});
    }
    return () => { active = false; };
  }, [customerId, areaModal.visible]);
  const [areaNameDraft, setAreaNameDraft] = useState("");
  const [isOpeningPicker, setIsOpeningPicker] = useState(false);
  const [importMessage, setImportMessage] = useState('');
  const camera = useRef<CameraView>(null);
  const [cameraArea, setCameraArea] = useState<string | null>(null);
  const [takingShot, setTakingShot] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [rearLenses, setRearLenses] = useState<string[]>([]);
  const [lensMode, setLensMode] = useState<"main" | "ultra" | "tele">("main");
  const [zoomStep, setZoomStep] = useState(0);
  const pinchDistance = useRef<number | null>(null);
  function trackCameraPinch(event: GestureResponderEvent) {
    const touches = event.nativeEvent.touches;
    if (touches.length !== 2) {
      pinchDistance.current = null;
      return;
    }
    const [first, second] = touches;
    const distance = Math.hypot(first.pageX - second.pageX, first.pageY - second.pageY);
    const previous = pinchDistance.current;
    pinchDistance.current = distance;
    if (previous && distance > 0) {
      const change = 4 * Math.log2(distance / previous);
      setZoomStep(step => Math.max(0, Math.min(8, step + change)));
    }
  }

  const mainLens = rearLenses.find(name => /wide|main|fusion/i.test(name) && !/ultra|dual|triple/i.test(name))
    ?? rearLenses.find(name => /^back camera$/i.test(name));
  const ultraLens = rearLenses.find(name => /ultra/i.test(name));
  const teleLens = rearLenses.find(name => /telephoto/i.test(name));
  const activeLens = lensMode === "ultra" ? ultraLens : lensMode === "tele" ? teleLens : mainLens;
  const shutterBusy = useRef(false);
  function closeCamera() {
    if (!shutterBusy.current) setCameraArea(null);
  }

  async function pressShutter() {
    if (!cameraArea || !cameraReady || shutterBusy.current || !camera.current || photos.length >= MAX_WALKTHROUGH_PHOTOS) return;
    const operation = pickerOperation.current;
    shutterBusy.current = true;
    setTakingShot(true);
    try {
      const photo = await camera.current.takePictureAsync({ quality: 1 });
      if (operation !== pickerOperation.current) return;
      if (!photo) throw new Error("No photo returned");
      await addAssetsToGroup(cameraArea, [photo]);
    } catch {
      Alert.alert("Photo could not be captured", "Try taking the photo again.");
    } finally {
      shutterBusy.current = false;
      setTakingShot(false);
    }
  }

  const pickerOperation = useRef(0);
  const pickerBusy = useRef(false);
  const [pickerCanCancel, setPickerCanCancel] = useState(false);
  useEffect(() => () => { pickerOperation.current += 1; }, [key]);
  function cancelPhotoSelection() {
    pickerOperation.current += 1;
    pickerBusy.current = false;
    setPickerCanCancel(false);
    setIsOpeningPicker(false);
  }
  const [scanningArea, setScanningArea] = useState<string | null>(null);
  const [scannerEpoch, setScannerEpoch] = useState(0);
  const [isContinuing, setIsContinuing] = useState(false);
  const continueLock = useRef(false);
  const [photoViewer, setPhotoViewer] = useState<PhotoViewer | null>(null);

  const captureScrollRef = useRef<ScrollView>(null);
  const newAreaToReveal = useRef<string | null>(null);
  const areaInputRef = useRef<TextInput>(null);
  const photoViewerScrollRef = useRef<ScrollView>(null);
  const lastPhotoViewerTapTime = useRef(0);
  const photoViewerIsZoomed = useRef(false);

  const photos = useMemo(
    () => groups.flatMap((group) => group.photos),
    [groups]
  );

  const scans = useMemo(() => captureLog(groups), [groups]);
  const scanCount = scans.length;
  const nextOrder = nextScanOrder(scans);
  const canChangeScan = draftReady && !isContinuing && !isOpeningPicker && scanningArea === null;

  function changeScan(id: string, notes?: string) {
    setGroups(current => current.map(area => {
      if (!area.scans?.some(scan => scan.id === id)) return area;
      return { ...area, scans: notes === undefined
        ? area.scans.filter(scan => scan.id !== id)
        : area.scans.map(scan => scan.id === id ? { ...scan, notes } : scan) };
    }));
  }

  async function captureBarcode(groupId: string, scan: BarcodeScan, labelPhoto?: ScanLabelPhoto) {
    const current = groups.find(group => group.id === groupId);
    if (!current) throw new Error('This area is no longer available.');
    if (scanCount >= 100) throw new Error('This walkthrough already has 100 scans. Start another walkthrough for more.');
    if (current.scans?.some(value => scanKey(value) === scanKey(scan))) throw new Error('Already scanned in this area.');
    if (labelPhoto && photos.length >= MAX_WALKTHROUGH_PHOTOS) throw new Error('500-photo limit reached. Remove a photo or save the scan without a label photo.');
    const scanId = createId('barcode');
    const photoId = labelPhoto ? createId('scan-label') : undefined;
    const next = groups.map(group => {
      if (group.id !== groupId) return group;
      const updated = addAreaScan(group, { ...scan, scan_order: nextOrder }, scanId);
      return { ...updated, scans: updated.scans?.map(value => value.id === scanId ? { ...value, labelPhotoId: photoId } : value), photos: labelPhoto ? [...group.photos, { id: photoId!, uri: labelPhoto.uri, width: labelPhoto.width, height: labelPhoto.height, location: group.name, fileName: `${photoId}.jpg`, mimeType: 'image/jpeg', fileSize: 0 }] : group.photos };
    });
    const saved = await storeGroups(key, next);
    if (!saved) throw new Error('The draft changed while saving. Scan again to confirm the item.');
    await indexDraft(saved);
    setGroups(saved);
  }

  function openCreateAreaModal() {
    setAreaNameDraft("");
    setAreaModal({ visible: true, mode: "create", groupId: null });
    setTimeout(() => areaInputRef.current?.focus(), 300);
  }

  function addArea(name: string) {
    if (newAreaToReveal.current === name) return;
    const area = { id: createId("area"), name, photos: [] };
    newAreaToReveal.current = name;
    setGroups(current => [...current, area]);
  }

  function useUnassignedArea() {
    if (!draftReady || groups.some(group => group.name.trim().toLowerCase() === "unassigned")) return;
    addArea("Unassigned");
  }

  function openRenameAreaModal(group: LocationGroup) {
    setAreaNameDraft(group.name);
    setAreaModal({ visible: true, mode: "rename", groupId: group.id });
    setTimeout(() => areaInputRef.current?.focus(), 300);
  }

  function closeAreaModal() {
    setAreaModal({ visible: false, mode: "create", groupId: null });
    setAreaNameDraft("");
  }

  function saveArea() {
    const cleanedName = areaNameDraft.trim();

    if (!cleanedName) {
      Alert.alert(
        "Enter an area name",
        "Use a name such as Maintenance Area, Production, or Shipping."
      );
      return;
    }

    const duplicateExists = groups.some(
      (group) =>
        group.id !== areaModal.groupId &&
        group.name.trim().toLowerCase() === cleanedName.toLowerCase()
    );

    if (duplicateExists) {
      Alert.alert("Area already exists", "Use a different area name.");
      return;
    }

    if (areaModal.mode === "rename" && areaModal.groupId) {
      setGroups((current) =>
        current.map((group) =>
          group.id === areaModal.groupId
            ? {
                ...group,
                name: cleanedName,
                photos: group.photos.map((photo) => ({
                  ...photo,
                  location: cleanedName,
                })),
              }
            : group
        )
      );
    } else {
      addArea(cleanedName);
    }

    closeAreaModal();
  }

  function removeArea(group: LocationGroup) {
    const photoText =
      group.photos.length === 0
        ? ""
        : ` and its ${group.photos.length} selected ${
            group.photos.length === 1 ? "photo" : "photos"
          }`;

    Alert.alert(
      "Delete area?",
      `Delete ${group.name}${photoText}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () =>
            setGroups((current) =>
              current.filter((item) => item.id !== group.id)
            ),
        },
      ]
    );
  }

  function showAreaMenu(group: LocationGroup) {
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options: ["Cancel", "Rename Area", "Delete Area"],
          cancelButtonIndex: 0,
          destructiveButtonIndex: 2,
          title: group.name,
        },
        (buttonIndex) => {
          if (buttonIndex === 1) openRenameAreaModal(group);
          if (buttonIndex === 2) removeArea(group);
        }
      );
      return;
    }

    Alert.alert(group.name, "Choose an action", [
      { text: "Rename Area", onPress: () => openRenameAreaModal(group) },
      { text: "Delete Area", style: "destructive", onPress: () => removeArea(group) },
      { text: "Cancel", style: "cancel" },
    ]);
  }

  async function addAssetsToGroup(
    groupId: string,
    assets: ImagePicker.ImagePickerAsset[],
    libraryImport = false
  ) {
    if (assets.some(asset => asset.width > 0 && asset.height > 0 && Math.min(asset.width, asset.height) < 700)) {
      Alert.alert("Check photo detail", "A photo has a short edge below 700 pixels. Zoom in to check that part numbers are readable; remove it and retake closer if needed. This checks resolution, not blur or lighting.");
    }
    {
      const currentGroups = groups;
      const currentCount = currentGroups.reduce(
        (total, group) => total + group.photos.length,
        0
      );
      const remainingSlots = MAX_WALKTHROUGH_PHOTOS - currentCount;

      if (remainingSlots <= 0) {
        Alert.alert(
          "500-photo limit reached",
          "Remove a photo before adding another one."
        );
        return;
      }

      const targetGroup = currentGroups.find((group) => group.id === groupId);
      if (!targetGroup) return;

      const existingUris = new Set(
        currentGroups.flatMap((group) => group.photos.map((photo) => photo.uri))
      );
      const assetIds = new Set(currentGroups.flatMap(group => group.photos.map(photo => photo.assetId).filter(Boolean)));
      const uniqueAssets = assets.filter(asset => {
        if (existingUris.has(asset.uri) || (asset.assetId && assetIds.has(asset.assetId))) return false;
        existingUris.add(asset.uri);
        if (asset.assetId) assetIds.add(asset.assetId);
        return true;
      });
      const acceptedAssets = uniqueAssets.slice(0, remainingSlots);

      if (uniqueAssets.length > remainingSlots) {
        Alert.alert(
          "Some photos were not added",
          `WalkthroughAI supports up to ${MAX_WALKTHROUGH_PHOTOS} photos per walkthrough.`
        );
      }

      const newPhotos: SelectedPhoto[] = acceptedAssets.map((asset, index) => ({
        id: createId(`photo-${index}`),
        assetId: asset.assetId,
        uri: asset.uri,
        fileName:
          asset.fileName ??
          `inventory-photo-${Date.now()}-${index + 1}.jpg`,
        mimeType: asset.mimeType ?? "image/jpeg",
        location: targetGroup.name,
        width: asset.width ?? 0,
        height: asset.height ?? 0,
        fileSize: asset.fileSize ?? 0,
      }));

      if (libraryImport && Platform.OS !== 'web') {
        const operation = pickerOperation.current;
        const skipped = assets.length - newPhotos.length;
        let added = 0;
        let failed = 0;
        const total = newPhotos.length;
        const complete = () => `${added} added · ${skipped} skipped · ${failed} failed`;
        if (!total) {
          setImportMessage(complete());
          return;
        }
        setImportMessage(`Saved 0 of ${total} selected originals`);
        setSaveStatus('saving');
        try {
          const saved = await storeGroups(key, currentGroups, {
            groupId, photos: newPhotos,
            onCheckpoint: (savedCount, failedCount, checkpoint) => {
              if (savedCount > added) {
                // The capture index is advisory. The committed draft owns its photos.
                void indexDraft(checkpoint).catch(() => {});
              }
              added = savedCount;
              failed = failedCount;
              if (operation === pickerOperation.current) {
                setImportMessage(`Saved ${added} of ${total} selected originals${failed ? ` · ${failed} failed` : ''}`);
              }
            },
          });
          if (operation !== pickerOperation.current) return;
          if (!saved) throw new Error("The draft changed during import.");
          setGroups(saved);
          setSaveStatus('saved');
        } catch {
          if (operation !== pickerOperation.current) return;
          failed = total - added;
          setSaveStatus('error');
        }
        setImportMessage(complete());
        if (failed) Alert.alert('Some originals could not be saved', complete() + '. You can select the missing photos again.');
        return;
      }

      const next = currentGroups.map((group) =>
        group.id === groupId
          ? { ...group, photos: [...group.photos, ...newPhotos] }
          : group
      );
      // Save original bytes and metadata before reporting a successful capture.
      setGroups(next);
      setSaveStatus('saving');
      try { await storeGroups(key, next); }
      catch { setSaveStatus('error'); Alert.alert('Photo save needs attention', 'The photo is visible, but could not be saved on this device. Keep the app open and free some storage.'); }
    }
  }

  async function takePhoto(groupId: string) {
    if (pickerBusy.current) return;
    setImportMessage('');
    pickerBusy.current = true;
    const operation = ++pickerOperation.current;
    setPickerCanCancel(true);
    try {
      setIsOpeningPicker(true);
      const permission = await ImagePicker.requestCameraPermissionsAsync();

      if (operation !== pickerOperation.current) return;
      if (!permission.granted) {
        Alert.alert(
          "Camera permission needed",
          "Please allow camera access so WalkthroughAI can photograph inventory labels."
        );
        return;
      }

      if (Platform.OS !== "web") {
        setScanningArea(null);
        setScannerEpoch(value => value + 1);
        pinchDistance.current = null;
        setCameraReady(false);
        setLensMode("main");
        setZoomStep(0);
        setCameraArea(groupId);
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"],
        quality: 1,
        allowsEditing: false,
      });

      if (operation !== pickerOperation.current) return;
      setPickerCanCancel(false);
      if (!result.canceled && result.assets.length > 0) {
        await addAssetsToGroup(groupId, result.assets);
      }
    } catch (error) {
      if (operation !== pickerOperation.current) return;
      console.error("Camera error:", error);
      Alert.alert("Camera error", "The camera could not be opened. Try again.");
    } finally {
      if (operation === pickerOperation.current) {
        pickerBusy.current = false;
        setPickerCanCancel(false);
        setIsOpeningPicker(false);
      }
    }
  }

  async function choosePhotos(groupId: string) {
    if (pickerBusy.current) return;
    if (photos.length >= MAX_WALKTHROUGH_PHOTOS) {
      Alert.alert('500-photo limit reached', 'Remove a photo before adding another one.');
      return;
    }
    setImportMessage('');
    pickerBusy.current = true;
    const operation = ++pickerOperation.current;
    setPickerCanCancel(true);
    try {
      setIsOpeningPicker(true);
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (operation !== pickerOperation.current) return;
      if (!permission.granted) {
        Alert.alert(
          "Photo permission needed",
          "Please allow photo-library access so you can select inventory photos."
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: true,
        allowsEditing: false,
        quality: 1,
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current,
        selectionLimit: Math.max(1, MAX_WALKTHROUGH_PHOTOS - photos.length),
        orderedSelection: true,
      });

      if (operation !== pickerOperation.current) return;
      setPickerCanCancel(false);
      if (!result.canceled && result.assets.length > 0) {
        await addAssetsToGroup(groupId, result.assets, true);
      }
    } catch (error) {
      if (operation !== pickerOperation.current) return;
      console.error("Photo-library error:", error);
      Alert.alert(
        "Photo-library error",
        "Your photos could not be opened. Try again."
      );
    } finally {
      if (operation === pickerOperation.current) {
        pickerBusy.current = false;
        setPickerCanCancel(false);
        setIsOpeningPicker(false);
      }
    }
  }

  async function chooseZip(groupId: string) {
    if (pickerBusy.current) return;
    const remaining = MAX_WALKTHROUGH_PHOTOS - photos.length;
    if (remaining <= 0) {
      Alert.alert('500-photo limit reached', 'Remove a photo before importing a ZIP.');
      return;
    }
    const area = groups.find(group => group.id === groupId);
    if (!area) return;
    pickerBusy.current = true;
    const operation = ++pickerOperation.current;
    const active = () => operation === pickerOperation.current;
    setIsOpeningPicker(true);
    setPickerCanCancel(true);
    setImportMessage('');
    let archive: PickedZip | null = null;
    let committed = groups, added = 0;
    try {
      archive = await pickPhotoZip();
      if (!archive || !active()) return;
      setPickerCanCancel(false);
      setImportMessage('Reading ZIP…');
      const seen = new Set(photos.flatMap(photo => photo.assetId ? [photo.assetId] : []));
      const result = await importPhotoZip(archive, remaining, seen, async batch => {
        const originals = batch.map(({ uri, fileName, fileSize, mimeType, assetId, width, height }) => ({
          id: createId('zip'), uri, fileName, fileSize, mimeType, assetId, width, height, location: area.name,
        }));
        const next = committed.map(group => group.id === groupId ? { ...group, photos: [...group.photos, ...originals] } : group);
        const saved = await storeGroups(key, next);
        if (!saved) throw new Error('The draft changed. Reopen it before trying again.');
        committed = Platform.OS === 'web' ? next : saved;
        added += originals.length;
        if (active()) await indexDraft(committed).catch(() => {});
      }, (done, total) => {
        if (active()) setImportMessage(`Reading ZIP · ${done} of ${total} photos checked · ${added} saved`);
      }, active);
      if (active()) {
        setImportMessage(describeZip(result));
        if (result.failed) Alert.alert('ZIP import', describeZip(result) + '\n\n' + result.firstFailure);
      }
    } catch (error) {
      if (active()) {
        const reason = error instanceof Error ? error.message : 'Could not open or save the ZIP.';
        setImportMessage(`${added} photos saved from ZIP`);
        Alert.alert('ZIP import stopped', `${reason}\n\n${added} photos saved. You can retry the same ZIP.`);
      }
    } finally {
      try { archive?.close(); }
      finally {
        if (active()) {
          if (added) setGroups(committed);
          pickerBusy.current = false;
          setPickerCanCancel(false);
          setIsOpeningPicker(false);
        }
      }
    }
  }

  function removePhoto(groupId: string, photoId: string) {
    setGroups((current) =>
      current.map((group) =>
        group.id === groupId
          ? {
              ...group,
              photos: group.photos.filter((photo) => photo.id !== photoId),
              scans: group.scans?.map(scan => scan.labelPhotoId === photoId ? { ...scan, labelPhotoId: undefined } : scan),
            }
          : group
      )
    );
  }

  function openPhotoViewer(
    photo: SelectedPhoto,
    locationName: string,
    index: number,
    count: number
  ) {
    setPhotoViewer({
      uri: photo.uri,
      label: `${locationName} · Photo ${index + 1} of ${count}`,
    });
    lastPhotoViewerTapTime.current = 0;
    photoViewerIsZoomed.current = false;
  }

  function closePhotoViewer() {
    setPhotoViewer(null);
    lastPhotoViewerTapTime.current = 0;
    photoViewerIsZoomed.current = false;
  }

  function handlePhotoViewerTap() {
    const currentTapTime = Date.now();
    const elapsed = currentTapTime - lastPhotoViewerTapTime.current;
    lastPhotoViewerTapTime.current = currentTapTime;

    if (elapsed <= 0 || elapsed > 320) return;

    lastPhotoViewerTapTime.current = 0;
    const shouldZoomIn = !photoViewerIsZoomed.current;
    const zoomScale = shouldZoomIn ? 2.5 : 1;
    const targetWidth = windowWidth / zoomScale;
    const targetHeight = photoViewerImageHeight / zoomScale;

    photoViewerScrollRef.current?.scrollResponderZoomTo({
      x: shouldZoomIn ? (windowWidth - targetWidth) / 2 : 0,
      y: shouldZoomIn ? (photoViewerImageHeight - targetHeight) / 2 : 0,
      width: targetWidth,
      height: targetHeight,
      animated: true,
    });

    photoViewerIsZoomed.current = shouldZoomIn;
  }

  async function continueToUpload() {
    if (!draftReady || continueLock.current) return;
    if (groups.some(group => group.photos.some(photo => !photo.uri))) {
      Alert.alert("Replace missing photos", "Remove or replace unavailable photos before continuing. The rest of the draft is saved.");
      return;
    }
    if (scanningArea !== null) {
      Alert.alert("Finish scanning?", "Continue with the photos and scans already saved. If a code is still waiting for Save & next, keep scanning and save it first.", [
        { text: "Keep scanning", style: "cancel" },
        { text: "Continue with saved items", onPress: () => void saveAndContinue() },
      ]);
      return;
    }
    await saveAndContinue();
  }

  async function inviteTeammate() {
    if (!session || !customerId || continueLock.current) return;
    continueLock.current=true;setIsContinuing(true);
    try {
      const response=await apiFetch(`${API_BASE_URL}/api/team-walkthroughs`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({customer_id:customerId,name:`${selectedCustomerName} · ${new Date().toLocaleDateString()}`.slice(0,120)})});
      const data=await response.json();if(!response.ok)throw new Error(data.error || 'Invitation setup failed.');
      const saved=await storeGroups(draftKey(session.user.id,`team:${data.id}`),groups);
      if (!saved) throw new Error('Photos could not be copied to the shared draft. Your original draft is still available.');
      await saveCaptureDraft(session.user.id,{customerId:'',teamSessionId:data.id,teamArea:groups[0]?.name||'',customerName:selectedCustomerName,contactName:'',photoCount:photos.length,scanCount});
      if (photos.length || scanCount) {
        const presence=await apiFetch(`${API_BASE_URL}/api/team-walkthroughs/${data.id}/presence`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({area:groups[0]?.name||'My areas',state:'capturing'})});
        if(!presence.ok)throw new Error('Shared visit created, but area status could not be saved. Open Shared walkthroughs to continue.');
      }
      await writeDraft(key,null);
      await saveCaptureDraft(session.user.id,{customerId:String(customerId),customerName:selectedCustomerName,contactName:'',photoCount:0,scanCount:0});
      router.replace({pathname:'/shared',params:{visitId:data.id}});
    } catch(error) { Alert.alert('Could not start sharing',String(error)); }
    finally {continueLock.current=false;setIsContinuing(false);}
  }

  async function saveAndContinue() {
    if (continueLock.current) return;
    continueLock.current = true;
    setIsContinuing(true);
    try {
      const saved = await storeGroups(key, groups);
      if (!saved) throw new Error("Draft changed while saving");
      // Unmount the camera before opening review, including on the back stack.
      setScanningArea(null);
      setScannerEpoch(value => value + 1);
      if (photos.length === 0 && scanCount === 0) {
        Alert.alert(
          "Add a photo or scan",
          "Add inventory photos or scan a barcode or QR code before continuing."
        );
        return;
      }

      router.push({
        pathname: "/upload",
        params: {
          photos: "",
          savedDraft: "true",
          teamSessionId: typeof teamSessionId === "string" ? teamSessionId : "",
          teamArea: typeof teamArea === "string" ? teamArea : "",
          customerId: typeof customerId === "string" ? customerId : "",
          customerName: selectedCustomerName,
          customerEmail:
            typeof customerEmail === "string" ? customerEmail : "",
          contactName: typeof contactName === "string" ? contactName : "",
        },
      });
    } catch {
      Alert.alert("Unable to save draft", "Keep the app open and try again. Device storage may be full.");
    } finally {
      continueLock.current = false;
      setIsContinuing(false);
    }
  }

  const [showOptions, setShowOptions] = useState(false);
  const wideLayout = windowWidth >= 760 && (fontScale ?? 1) <= 1.2;
  const locationSummary = `${groups.length} ${
    groups.length === 1 ? "area" : "areas"
  } · ${photos.length} ${photos.length === 1 ? "photo" : "photos"} · ${scanCount} scans`;

  const captureOptions = (!teamSessionId && !!customerId) || photos.length > 0 ? (
    <View style={styles.captureOptions}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: showOptions }}
        onPress={() => setShowOptions(open => !open)} style={styles.optionsToggle}>
        <Text style={styles.optionsLabel}>Walkthrough options</Text>
        <Ionicons name={showOptions ? "chevron-up" : "chevron-down"} size={18} color={palette.link} />
      </Pressable>
      {showOptions && <View style={styles.optionsBody}>
        {!teamSessionId && !!customerId && (
          <Pressable accessibilityRole="button" disabled={isOpeningPicker || isContinuing || !draftReady}
            onPress={() => void inviteTeammate()} style={styles.inviteButton}>
            <Text style={styles.optionsLabel}>Invite teammate to this walkthrough</Text>
          </Pressable>
        )}
        {photos.length > 0 && (
          <PhotoExport resumeScope={key} archiveName={selectedCustomerName + " photos"} photos={() =>
            groups.flatMap(group => group.photos.map(photo => ({ id: photo.id, uri: photo.uri, name: photo.fileName, area: group.name })))
          } />
        )}
      </View>}
    </View>
  ) : null;

  return (
    <WorkspaceScreen style={styles.safeArea} onNavigationBlocked={isOpeningPicker || isContinuing || saveStatus === "saving"
      ? () => Alert.alert("Please wait", "Let your photos finish saving before leaving capture.")
      : undefined}>
      <View style={styles.screen}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={() => goBack()}
            style={({ pressed }) => [
              styles.backButton,
              pressed && styles.buttonPressed,
            ]}
          >
            <Ionicons name="chevron-back" size={30} color={palette.link} />
          </Pressable>

          <View style={styles.headerTextContainer}>
            <Text style={styles.headerTitle}>Capture Inventory</Text>
            <Text numberOfLines={1} style={styles.customerName}>
              {selectedCustomerName}
            </Text>
            <Text style={styles.headerSubtitle}>{draftReady ? locationSummary : "Checking saved photos…"}</Text>
          </View>
        </View>

        <ScrollView
          ref={captureScrollRef}
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {!draftReady ? <View accessibilityLiveRegion="polite" style={styles.loadingDraft}>
            <ActivityIndicator size="large" color={palette.link} />
            <Text style={styles.emptyText}>Opening saved walkthrough…</Text>
          </View> : <>
          {groups.length > 0 && (
            <View style={styles.toolbar}>
              <View style={styles.toolbarText}>
                <Text style={styles.toolbarTitle}>Areas</Text>
                <Text style={styles.toolbarSubtitle}>
                  Group photos by where they were taken.
                </Text>
              </View>

                <Pressable
                  accessibilityRole="button"
                  disabled={isOpeningPicker} onPress={openCreateAreaModal}
                  style={({ pressed }) => [
                    styles.addAreaButton,
                    pressed && styles.buttonPressed,
                  ]}
                >
                  <Ionicons name="add" size={19} color={palette.paper} />
                  <Text style={styles.addAreaButtonText}>Add Area</Text>
                </Pressable>
            </View>
          )}
          {groups.length > 0 && captureOptions}
          {teamSessionId ? <Text style={{color:palette.link,paddingBottom:12}}>Shared walkthrough · Your photos contribute to the combined inventory.</Text> : null}
          {groups.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyTitle}>Where are you capturing inventory?</Text>
              <Text style={styles.emptyText}>
                Add an area to keep its photos and scans together, or start without one.
              </Text>
              <Pressable
                accessibilityRole="button"
                disabled={isOpeningPicker} onPress={openCreateAreaModal}
                style={({ pressed }) => [
                  styles.addFirstAreaButton,
                  pressed && styles.buttonPressed,
                ]}
              >
                <Ionicons name="add-circle-outline" size={21} color={palette.paper} />
                <Text style={styles.addFirstAreaButtonText}>Add an area</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Continue without assigning an area"
                onPress={useUnassignedArea}
                style={({ pressed }) => [
                  styles.unassignedAreaButton,
                  pressed && styles.buttonPressed,
                ]}
              >
                <Ionicons name="remove-circle-outline" size={20} color={palette.link} />
                <Text style={styles.unassignedAreaButtonText}>
                  Start without an area
                </Text>
              </Pressable>
            </View>
          ) : (
            <View
              style={styles.areaList}
              onLayout={({ nativeEvent }) => {
                if (newAreaToReveal.current !== groups[groups.length - 1]?.name) return;
                newAreaToReveal.current = null;
                captureScrollRef.current?.scrollTo({ y: nativeEvent.layout.y, animated: true });
              }}
            >
              {groups.slice().reverse().map((group) => (
                <View key={group.id} style={styles.areaCard}>
                  <View style={styles.areaHeader}>
                    <View style={styles.areaHeaderText}>
                      <Text numberOfLines={1} style={styles.areaName}>
                        {group.name}
                      </Text>
                      <Text style={styles.areaMeta}>
                        {group.photos.length} {group.photos.length === 1 ? "photo" : "photos"} · {group.scans?.length || 0} scans
                      </Text>
                    </View>

                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`More options for ${group.name}`}
                      disabled={isOpeningPicker || scanningArea !== null} onPress={() => showAreaMenu(group)}
                      style={({ pressed }) => [
                        styles.moreButton,
                        pressed && styles.buttonPressed,
                      ]}
                    >
                      <Ionicons name="ellipsis-horizontal" size={22} color={palette.muted} />
                    </Pressable>
                  </View>

                  {group.photos.length > 0 ? (
                    <FlatList
                      horizontal
                      data={group.photos.slice().reverse()}
                      keyExtractor={photo => photo.id}
                      initialNumToRender={8}
                      windowSize={5}
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.thumbnailRow}
                      renderItem={({ item: photo, index: displayIndex }) => {
                        const index = group.photos.length - 1 - displayIndex;
                        return (
                        <View key={photo.id} style={styles.thumbnailCard}>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Preview photo ${index + 1}`}
                            onPress={() =>
                              openPhotoViewer(
                                photo,
                                group.name,
                                index,
                                group.photos.length
                              )
                            }
                            style={({ pressed }) => [
                              styles.thumbnailButton,
                              pressed && styles.thumbnailPressed,
                            ]}
                          >
                            <Image
                              source={{ uri: photo.uri }}
                              resizeMode="cover"
                              style={styles.thumbnailImage}
                            />
                          </Pressable>

                          <View style={styles.photoIndexBadge}>
                            <Text style={styles.photoIndexText}>{index + 1}</Text>
                          </View>

                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Remove photo ${index + 1}`}
                            disabled={isOpeningPicker} onPress={() => removePhoto(group.id, photo.id)}
                            style={({ pressed }) => [
                              styles.removePhotoButton,
                              pressed && styles.buttonPressed,
                            ]}
                          >
                            <Ionicons name="close" size={15} color={palette.paper} />
                          </Pressable>
                        </View>
                        );
                      }}
                    />
                  ) : (
                    <Text style={styles.areaEmptyText}>
                      No photos added yet.
                    </Text>
                  )}

                  <View style={wideLayout && styles.widePhotoActions}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Take a photo for ${group.name}`}
                      disabled={!draftReady || isContinuing || isOpeningPicker || scanningArea !== null}
                      onPress={() => void takePhoto(group.id)}
                      style={({ pressed }) => [
                        styles.photoActionButton,
                        styles.takePhotoButton,
                        wideLayout && styles.wideCamera,
                        pressed && styles.buttonPressed,
                        isOpeningPicker && styles.disabledButton,
                      ]}
                    >
                      <Ionicons name="camera-outline" size={20} color={palette.paper} />
                      <Text style={styles.takePhotoButtonText}>Take Photo</Text>
                    </Pressable>
                    <View style={[styles.photoActionRow, wideLayout && styles.wideImportRow]}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Choose photos for ${group.name}`}
                        disabled={!draftReady || isContinuing || isOpeningPicker || scanningArea !== null}
                        onPress={() => void choosePhotos(group.id)}
                        style={({ pressed }) => [
                          styles.photoActionButton,
                          styles.choosePhotosButton,
                          pressed && styles.buttonPressed,
                          isOpeningPicker && styles.disabledButton,
                        ]}
                      >
                        <Ionicons name="images-outline" size={20} color={palette.link} />
                        <Text style={styles.choosePhotosButtonText}>Choose Photos</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button" accessibilityLabel={`Import ZIP for ${group.name}`}
                        disabled={!draftReady || isContinuing || isOpeningPicker || scanningArea !== null}
                        onPress={() => void chooseZip(group.id)}
                        style={({ pressed }) => [styles.photoActionButton, styles.choosePhotosButton,
                          pressed && styles.buttonPressed,
                          isOpeningPicker && styles.disabledButton]}>
                        <Ionicons name="folder-open-outline" size={19} color={palette.link} />
                        <Text style={styles.choosePhotosButtonText}>Import ZIP</Text>
                      </Pressable>
                    </View>
                  </View>
                  <BarcodeScanner key={`${group.id}-${scannerEpoch}`} continuous allowLabelPhoto nextOrder={nextOrder} existing={group.scans || []} otherScans={groups.filter(other => other.id !== group.id).flatMap(other => other.scans || [])}
                    blocked={!draftReady || isContinuing || isOpeningPicker || (scanningArea !== null && scanningArea !== group.id)}
                    title={`Scan in ${group.name}`} attachLabel="Save scan in this area" contextText="Scans stay in order across areas. Add notes or a label photo before saving. Works offline."
                    onBusy={busy => setScanningArea(busy ? group.id : null)} onAttach={(scan, photo) => captureBarcode(group.id, scan, photo)} />
                </View>
              ))}
            </View>
          )}

          <ScannedBarcodes capture scans={scans}
            onNoteChange={canChangeScan ? (scan, notes) => changeScan(scan.id, notes) : undefined}
            onRemove={canChangeScan ? scan => changeScan(scan.id) : undefined} />
          {groups.length === 0 && captureOptions}
          {isOpeningPicker && (
            <View accessibilityLiveRegion="polite" style={{ padding: 16, gap: 12 }}>
              <Text style={{ color: palette.ink, fontWeight: '700' }}>
                {pickerCanCancel ? 'Preparing selected photos…' : 'Saving photos on this device…'}
              </Text>
              <Text style={{ color: palette.muted }}>Large selections and photos stored in iCloud can take longer. Keep the app open.</Text>
              {pickerCanCancel && <Pressable accessibilityRole="button" onPress={cancelPhotoSelection} style={{ paddingVertical: 12 }}>
                <Text style={{ color: palette.link, fontWeight: '700' }}>Cancel selection and try again</Text>
              </Pressable>}
            </View>
          )}
          </>}
        </ScrollView>

        {draftReady && (photos.length > 0 || scanCount > 0 || !!importMessage || saveStatus === "error" || connection === "offline") && <View style={styles.footer}>
          <Text accessibilityLiveRegion="polite" style={{ color: saveStatus === 'error' ? palette.danger : palette.link, fontSize: 12, textAlign: 'center', marginBottom: 8 }}>
            {importMessage ? importMessage + '\n' : ''}
            {saveStatus === 'saving' ? (isOpeningPicker && importMessage ? '' : 'Saving photos on this device…') : saveStatus === 'error' ? 'Device save failed · keep the app open' : `${photos.length} photos · ${scanCount} scans saved on this device`}
            {connection === 'offline' ? '\nConnection unavailable · keep taking photos. Upload when connected.' : ''}
            {Platform.OS === 'web' ? '\nBrowser storage can be cleared by your browser.' : ''}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={continueToUpload}
            disabled={!draftReady || isContinuing || isOpeningPicker || saveStatus === 'saving' || (photos.length === 0 && scanCount === 0)}
            style={({ pressed }) => [
              styles.continueButton,
              (!draftReady || isContinuing || isOpeningPicker || saveStatus === 'saving' || (photos.length === 0 && scanCount === 0)) && styles.continueButtonDisabled,
              pressed && (photos.length > 0 || scanCount > 0) && styles.buttonPressed,
            ]}
          >
            <Text
              style={[
                styles.continueButtonText,
                (photos.length === 0 && scanCount === 0) && styles.continueButtonTextDisabled,
              ]}
            >
              {isContinuing ? "Opening review…" : photos.length === 0 && scanCount === 0 ? "Add photos or scan a code" : `Review capture · ${photos.length} photos · ${scanCount} scans`}
            </Text>
          </Pressable>
        </View>}

        <Modal
          visible={areaModal.visible}
          animationType="slide"
          presentationStyle="pageSheet"
          onRequestClose={closeAreaModal}
        >
          <SafeAreaView style={styles.modalSafeArea}>
            <KeyboardAvoidingView
              behavior={Platform.OS === "ios" ? "padding" : "height"}
              style={styles.modalKeyboardView}
            >
              <View style={styles.modalHeader}>
                <Pressable
                  accessibilityRole="button"
                  onPress={closeAreaModal}
                  style={({ pressed }) => [
                    styles.modalCancelButton,
                    pressed && styles.buttonPressed,
                  ]}
                >
                  <Text style={styles.modalCancelText}>Cancel</Text>
                </Pressable>

                <Text style={styles.modalTitle}>
                  {areaModal.mode === "rename" ? "Rename Area" : "Add an Area"}
                </Text>

                <View style={styles.modalHeaderSpacer} />
              </View>

              <ScrollView
                contentContainerStyle={styles.modalContent}
                keyboardShouldPersistTaps="handled"
                automaticallyAdjustKeyboardInsets
              >
                <View style={styles.modalIconWrap}>
                  <Ionicons name="location-outline" size={32} color={palette.link} />
                </View>
                <Text style={styles.modalPrompt}>Name this area</Text>
                <Text style={styles.modalHelp}>
                  Use the name people at this facility will recognize.
                </Text>

                {knownAreas.filter(name => !groups.some(group => group.name.toLowerCase() === name.toLowerCase())).map(name => (
                  <Pressable key={name} accessibilityRole="button" onPress={() => setAreaNameDraft(name)} style={{ minHeight: 44, justifyContent: 'center' }}>
                    <Text style={{ color: palette.link }}>{name}</Text>
                  </Pressable>
                ))}
                <TextInput
                  ref={areaInputRef}
                  value={areaNameDraft}
                  onChangeText={setAreaNameDraft}
                  placeholder="Example: Maintenance Area"
                  placeholderTextColor={palette.faint}
                  autoCapitalize="words"
                  returnKeyType="done"
                  onSubmitEditing={saveArea}
                  style={styles.areaInput}
                />

                <Pressable
                  accessibilityRole="button"
                  onPress={saveArea}
                  style={({ pressed }) => [
                    styles.modalSaveButton,
                    pressed && styles.buttonPressed,
                  ]}
                >
                  <Text style={styles.modalSaveButtonText}>
                    {areaModal.mode === "rename" ? "Save Name" : "Create Area"}
                  </Text>
                </Pressable>
              </ScrollView>
            </KeyboardAvoidingView>
          </SafeAreaView>
        </Modal>

        {cameraArea !== null && (
          <Modal visible presentationStyle="fullScreen" onRequestClose={closeCamera}>
            <SafeAreaView style={{ flex: 1, backgroundColor: "#000" }}>
              <View style={{ flex: 1 }}>
                <CameraView ref={camera} facing="back" style={{ flex: 1 }}
                  selectedLens={activeLens ?? (Platform.OS === "ios" ? "Back Wide Angle Camera" : undefined)}
                  zoom={zoomStep / 24}
                  onAvailableLensesChanged={({ lenses }) => setRearLenses(lenses)}
                  onCameraReady={() => setCameraReady(true)}
                  onMountError={() => { setCameraArea(null); Alert.alert("Camera unavailable", "Try opening the camera again."); }} />
                <View style={StyleSheet.absoluteFill} accessible={false}
                  onTouchStart={trackCameraPinch} onTouchMove={trackCameraPinch}
                  onTouchEnd={() => { pinchDistance.current = null; }}
                  onTouchCancel={() => { pinchDistance.current = null; }} />
              </View>
              <View style={{ flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 4 }}>
                <Pressable accessibilityRole="button" accessibilityLabel="Zoom out" disabled={zoomStep === 0}
                  onPress={() => setZoomStep(step => Math.max(0, step - 1))} style={{ padding: 12 }}>
                  <Text style={{ color: zoomStep ? "white" : "#777", fontSize: 22 }}>−</Text>
                </Pressable>
                {(["ultra", "main", "tele"] as const).filter(mode =>
                  mode === "main" || (mode === "ultra" ? ultraLens : teleLens)
                ).map(mode => (
                  <Pressable key={mode} accessibilityRole="button"
                    accessibilityState={{ selected: lensMode === mode && zoomStep === 0 }}
                    onPress={() => { setLensMode(mode); setZoomStep(0); }} style={{ padding: 12 }}>
                    <Text style={{ color: lensMode === mode ? "#ffd33d" : "white", fontWeight: "700" }}>
                      {mode === "ultra" ? "0.5×" : mode === "tele" ? "Tele" : "1×"}
                    </Text>
                  </Pressable>
                ))}
                <Pressable accessibilityRole="button" accessibilityLabel="Zoom in" disabled={zoomStep === 8}
                  onPress={() => setZoomStep(step => Math.min(8, step + 1))} style={{ padding: 12 }}>
                  <Text style={{ color: zoomStep < 8 ? "white" : "#777", fontSize: 22 }}>+</Text>
                </Pressable>
              </View>
              <Text style={{ color: palette.paper, textAlign: "center" }}>
                {takingShot ? "Saving photo…" : photos.length >= MAX_WALKTHROUGH_PHOTOS ? "500-photo limit reached" :
                  `${groups.find(group => group.id === cameraArea)?.photos.length ?? 0} photos in this area`}
              </Text>
              <View style={styles.cameraControls}>
                <Pressable accessibilityRole="button" accessibilityLabel="Done, return to Capture Inventory" disabled={takingShot} onPress={closeCamera} style={styles.cameraDone}>
                  <Text style={{ color: "white" }}>Done</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Take photo" disabled={!cameraReady || takingShot || photos.length >= MAX_WALKTHROUGH_PHOTOS}
                  onPress={pressShutter} style={{ width: 68, height: 68, borderRadius: 34, backgroundColor: cameraReady && !takingShot && photos.length < MAX_WALKTHROUGH_PHOTOS ? "white" : "#777" }} />
              </View>
            </SafeAreaView>
          </Modal>
        )}

        <Modal
          visible={photoViewer !== null}
          animationType="fade"
          presentationStyle="pageSheet"
          allowSwipeDismissal
          onDismiss={closePhotoViewer}
          onRequestClose={closePhotoViewer}
        >
          <View style={styles.photoViewerSafeArea}>
            <View
              style={[
                styles.photoViewerHeader,
                {
                  minHeight: 68 + safeAreaInsets.top,
                  paddingTop: safeAreaInsets.top,
                },
              ]}
            >
              <Pressable
                accessibilityRole="button"
                onPress={closePhotoViewer}
                style={({ pressed }) => [
                  styles.photoViewerCloseButton,
                  pressed && styles.buttonPressed,
                ]}
              >
                <Text style={styles.photoViewerCloseText}>Close</Text>
              </Pressable>

              <View style={styles.photoViewerTitleArea}>
                <Text numberOfLines={1} style={styles.photoViewerTitle}>
                  {photoViewer?.label || "Selected Photo"}
                </Text>
                <Text style={styles.photoViewerHint}>Pinch or double-tap to zoom</Text>
              </View>

              {photoViewer && <PhotoExport onDark photos={() => [{ uri: photoViewer.uri, name: photoViewer.label }]} />}
            </View>

            {photoViewer ? (
              <ScrollView
                ref={photoViewerScrollRef}
                style={styles.photoViewerScroll}
                contentContainerStyle={styles.photoViewerContent}
                centerContent
                minimumZoomScale={1}
                maximumZoomScale={5}
                onScroll={(event) => {
                  const zoomScale = event.nativeEvent.zoomScale;
                  if (typeof zoomScale === "number") {
                    photoViewerIsZoomed.current = zoomScale > 1.1;
                  }
                }}
                showsHorizontalScrollIndicator={false}
                showsVerticalScrollIndicator={false}
              >
                <Pressable accessibilityRole="button"
                  onPress={handlePhotoViewerTap}
                  style={{ width: windowWidth, height: photoViewerImageHeight }}
                >
                  <Image
                    source={{ uri: photoViewer.uri }}
                    resizeMode="contain"
                    style={styles.photoViewerImage}
                  />
                </Pressable>
              </ScrollView>
            ) : null}
          </View>
        </Modal>
      </View>
    </WorkspaceScreen>
  );
}

const styles = createPolishedStyles({
  safeArea: {
    flex: 1,
    backgroundColor: palette.canvas,
  },
  screen: {
    flex: 1,
    backgroundColor: palette.canvas,
  },
  header: {
    minHeight: 80,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: UI.screenPadding,
    paddingBottom: 15,
    borderBottomWidth: 1,
    borderBottomColor: palette.line,
  },
  backButton: {
    width: UI.navigationSize,
    minHeight: 48,
    borderRadius: UI.cardRadius,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: palette.tint,
    borderWidth: 1,
    borderColor: palette.line,
  },
  headerTextContainer: {minWidth: 0,
    flex: 1,
    marginLeft: 16,
  },
  headerTitle: {flexShrink: 1,
    color: palette.ink,
    fontSize: UI.pageTitle,
    fontWeight: "800",
  },
  customerName: {
    color: palette.link,
    fontSize: 14,
    fontWeight: "700",
    marginTop: 3,
  },
  headerSubtitle: {
    color: palette.muted,
    fontSize: 13,
    marginTop: 4,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: UI.screenPadding,
    paddingTop: 18,
    paddingBottom: 24,
  },
  toolbar: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    marginBottom: 18,
  },
  toolbarText: {minWidth: 0,
    flex: 1,
    paddingRight: 12,
  },
  toolbarTitle: {
    color: palette.ink,
    fontSize: 20,
    fontWeight: "800",
  },
  toolbarSubtitle: {
    color: palette.muted,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 4,
  },
  addAreaButton: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    backgroundColor: palette.blue,
    paddingHorizontal: 12,
    gap: 5,
  },
  addAreaButtonText: {
    color: palette.paper,
    fontSize: 13,
    fontWeight: "800",
  },
  loadingDraft: { padding: 28, alignItems: "center", gap: 12 },
  emptyState: {
    minHeight: 200,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 22,
    backgroundColor: palette.paper,
    padding: 20,
  },
  emptyTitle: {
    color: palette.ink,
    fontSize: 21,
    fontWeight: "800",
    marginTop: 18,
  },
  emptyText: {
    color: palette.muted,
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
    marginTop: 8,
  },
  addFirstAreaButton: {
    minHeight: UI.controlHeight,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: UI.cardRadius,
    backgroundColor: palette.blue,
    paddingHorizontal: 20,
    marginTop: 22,
    gap: 8,
  },
  addFirstAreaButtonText: {
    color: palette.paper,
    fontSize: 15,
    fontWeight: "800",
  },
  unassignedAreaButton: {
    minHeight: UI.controlHeight,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: UI.cardRadius,
    backgroundColor: palette.tint,
    borderWidth: 1,
    borderColor: palette.line,
    paddingHorizontal: 20,
    marginTop: 12,
    gap: 8,
  },
  unassignedAreaButtonText: {
    color: palette.link,
    fontSize: 15,
    fontWeight: "800",
  },
  captureOptions: { marginVertical: 8, borderTopWidth: 1, borderTopColor: palette.line },
  optionsToggle: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 4 },
  optionsLabel: { color: palette.link, fontWeight: "600", fontSize: 15 },
  optionsBody: { paddingVertical: 8, gap: 8 },
  inviteButton: { backgroundColor: palette.tint, borderRadius: 12, minHeight: 46, padding: 12, justifyContent: "center", alignItems: "center" },
  widePhotoActions: { flexDirection: "row", gap: 10, alignItems: "stretch" },
  wideCamera: { flex: 1, minWidth: 0 },
  wideImportRow: { flex: 2, marginTop: 0 },
  areaList: {
    gap: 14,
  },
  areaCard: {
    borderWidth: 1,
    borderColor: palette.line,
    borderRadius: UI.cardRadius,
    backgroundColor: palette.paper,
    padding: UI.cardPadding,
  },
  areaHeader: {
    flexDirection: "row",
    alignItems: "center",
  },
  areaHeaderText: {
    flex: 1,
  },
  areaName: {
    color: palette.ink,
    fontSize: 18,
    fontWeight: "800",
  },
  areaMeta: {
    color: palette.muted,
    fontSize: 12,
    marginTop: 4,
  },
  moreButton: {
    width: 44,
    minHeight: 48,
    borderRadius: UI.cardRadius,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: palette.tint,
  },
  thumbnailRow: {
    gap: 10,
    paddingVertical: 15,
  },
  thumbnailCard: {
    width: 108,
    height: 108,
    borderRadius: UI.cardRadius,
    overflow: "hidden",
    backgroundColor: palette.paper,
  },
  thumbnailButton: {
    width: "100%",
    height: "100%",
  },
  thumbnailImage: {
    width: "100%",
    height: "100%",
  },
  thumbnailPressed: {
    opacity: 0.82,
  },
  photoIndexBadge: {
    position: "absolute",
    left: 7,
    bottom: 7,
    minWidth: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 7,
    backgroundColor: "rgba(5, 15, 27, 0.86)",
  },
  photoIndexText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
  },
  removePhotoButton: {
    position: "absolute",
    top: 7,
    right: 7,
    width: 27,
    height: 27,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(5, 15, 27, 0.90)",
  },
  areaEmptyText: {
    color: palette.muted,
    fontSize: 13,
    paddingVertical: 18,
  },
  cameraControls: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 16,
  },
  cameraDone: {
    position: "absolute",
    left: 16,
    minHeight: 44,
    paddingHorizontal: 12,
    justifyContent: "center",
  },
  photoActionRow: {
    marginTop: 8,
    flexDirection: "row",
    gap: 10,
  },
  photoActionButton: {
    paddingHorizontal: 8,
    paddingVertical: 12,
    flex: 1,
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: UI.cardRadius,
    gap: 7,
  },
  takePhotoButton: {
    flex: 0,
    backgroundColor: palette.blue,
  },
  choosePhotosButton: {
    backgroundColor: palette.tint,
    borderWidth: 1,
    borderColor: palette.line,
  },
  takePhotoButtonText: {
    flexShrink: 1,
    textAlign: "center",
    color: palette.paper,
    fontSize: 13,
    fontWeight: "800",
  },
  choosePhotosButtonText: {
    flexShrink: 1,
    textAlign: "center",
    color: palette.link,
    fontSize: 13,
    fontWeight: "800",
  },
  footer: {
    paddingHorizontal: UI.screenPadding,
    paddingTop: 10,
    paddingBottom: 12,
    backgroundColor: palette.paper,
    borderTopWidth: 1,
    borderTopColor: palette.line,
  },
  continueButton: {
    minHeight: UI.controlHeight,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: UI.cardRadius,
    backgroundColor: palette.blue,
  },
  continueButtonDisabled: {
    backgroundColor: palette.muted,
  },
  continueButtonText: {
    color: palette.paper,
    fontSize: 16,
    fontWeight: "800",
  },
  continueButtonTextDisabled: {
    color: palette.paper,
  },
  modalSafeArea: {
    flex: 1,
    backgroundColor: palette.canvas,
  },
  modalKeyboardView: {
    flex: 1,
  },
  modalHeader: {
    minHeight: 62,
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: palette.line,
    paddingHorizontal: 16,
  },
  modalCancelButton: {
    width: 72,
    minHeight: 40,
    alignItems: "flex-start",
    justifyContent: "center",
  },
  modalCancelText: {
    color: palette.link,
    fontSize: 14,
    fontWeight: "700",
  },
  modalTitle: {
    flex: 1,
    color: palette.ink,
    fontSize: 17,
    fontWeight: "800",
    textAlign: "center",
  },
  modalHeaderSpacer: {
    width: 72,
  },
  modalContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 34,
    paddingBottom: 40,
  },
  modalIconWrap: {
    width: 68,
    height: 68,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: palette.tint,
    alignSelf: "center",
  },
  modalPrompt: {
    color: palette.ink,
    fontSize: 24,
    fontWeight: "800",
    textAlign: "center",
    marginTop: 22,
  },
  modalHelp: {
    color: palette.muted,
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
    marginTop: 8,
  },
  areaInput: {
    minHeight: 58,
    borderRadius: 16,
    backgroundColor: palette.paper,
    color: palette.ink,
    fontSize: 17,
    paddingHorizontal: 16,
    marginTop: 28,
  },
  modalSaveButton: {
    minHeight: UI.controlHeight,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: UI.cardRadius,
    backgroundColor: palette.blue,
    marginTop: 14,
  },
  modalSaveButtonText: {
    color: palette.paper,
    fontSize: 16,
    fontWeight: "800",
  },
  photoViewerSafeArea: {
    flex: 1,
    backgroundColor: "#02070D",
  },
  photoViewerHeader: {
    minHeight: 68,
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "#26384E",
    paddingHorizontal: 14,
  },
  photoViewerCloseButton: {
    width: 70,
    minHeight: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    backgroundColor: "#17283C",
  },
  photoViewerCloseText: {
    color: "#BFD5EA",
    fontSize: 13,
    fontWeight: "900",
  },
  photoViewerTitleArea: {
    flex: 1,
    alignItems: "center",
    paddingHorizontal: 10,
  },
  photoViewerTitle: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "900",
  },
  photoViewerHint: {
    color: "#71849D",
    fontSize: 12,
    marginTop: 2,
  },
  photoViewerHeaderSpacer: {
    width: 70,
  },
  photoViewerScroll: {
    flex: 1,
  },
  photoViewerContent: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  photoViewerImage: {
    width: "100%",
    height: "100%",
  },
  disabledButton: {
    opacity: 0.55,
  },
  buttonPressed: {
    opacity: 0.76,
    transform: [{ scale: 0.99 }],
  },
});
