import { palette } from "../constants/workspace";
import { WorkspaceScreen } from "../components/WorkspaceScreen";
import { PartPhotoStrip } from '../components/PartPhotoStrip';
import { FastenalPart } from '../components/FastenalPart';
import type { FastenalMatch, SourcingPart } from '../lib/part-photos';
import { useBackTo } from '../lib/back-navigation';
import { createPolishedStyles } from "../lib/polished-styles";
import { CompletedWalkthroughActions } from '../components/CompletedWalkthroughActions';
import { resolveReviewPhoto, reviewPhotos } from '../lib/review-photos';
import { InventoryItemSummary } from "../components/InventoryItemSummary";
import { captureScanRows, inScanOrder, mergeCaptureScans, isScanReference } from "../lib/capture-scans";
import { saveCaptureDraft } from "../lib/capture-drafts";
import { BarcodeScanner } from "../components/BarcodeScanner";
import { ScannedBarcodes } from "../components/ScannedBarcodes";
import { attachBarcode, nextScanOrder, removeBarcode, scanKey, type BarcodeScan } from "../lib/barcode-scans";
import { BarcodeSummary, type BarcodeEvidence } from "../components/BarcodeSummary";
import { useConnection } from "../hooks/use-connection";
import { PhotoNavigation } from "../components/PhotoNavigation";
import { UI } from "../constants/design";
import { clearNativeUpload, nativeUploadSupported, newBatchId, enqueueNativeUpload, nativeUploadStatus, serverBatchStatus, sendPhotoWhileOpen } from "../lib/native-upload";
import { completionAlertsSupported, setCompletionAlert, requestCompletionToken } from "../lib/completion-notifications";
import { SourcingPanel } from "../components/SourcingPanel";
import { SourcingState, applySourcingSelection } from "../lib/sourcing";
import { LabelSourcePhoto } from "../components/LabelSourcePhoto";
import { LabelRetakePanel } from "../components/LabelRetakePanel";
import { RetakeAttempt, RetakeReference, fillRetakeBlanks } from "../lib/label-retake";
import { photoOutcome, resultKey, mergeRecoveryResults } from "../lib/photo-accounting";
import { loadRecovery, saveRecovery, clearRecovery, cleanupRecoveryPhotos, retainPhotos, RecoveryDraft } from "../lib/recovery";
import { recoverUploadSession } from "../lib/upload-session";
import { useAuth } from "../contexts/AuthContext";
import Constants from "expo-constants";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { draftKey, restoreGroups, writeDraft } from "../lib/drafts";
import { Alert } from "../lib/alerts";
import * as ImageManipulator from "expo-image-manipulator";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,

  Animated,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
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
import {
  API_BASE_URL,
  apiFetch,
  getCurrentUserEmail,
} from "../lib/api";


const SOURCING_ENABLED = Constants.expoConfig?.extra?.appVariant === "test" && Constants.expoConfig?.extra?.sourcing === true;
const LABEL_RETAKES_ENABLED = Constants.expoConfig?.extra?.appVariant === "test" && Constants.expoConfig?.extra?.labelRetakes === true;

const UPLOAD_API_URL = `${API_BASE_URL}/api/upload-sessions`;

const FINALIZE_API_URL = `${API_BASE_URL}/api/finalize`;

const JOB_POLL_INTERVAL_MS = 2500;

const JOB_POLL_TIMEOUT_MS = 6 * 60 * 60 * 1000;

type SelectedPhoto = {
  fileSize?: number;
  id: string;
  uri: string;
  fileName: string;
  mimeType: string;
  location: string;
};

type RecognitionResult = {
  id?: number;
  scanned_barcodes?: BarcodeScan[];
  barcode_evidence?: BarcodeEvidence | null;
  photo: string;
  photo_url?: string | null;
  location: string;
  vendor: string;
  manufacturer: string;
  customer_part_number: string;
  fastenal_part_number: string;
  fastenal_match?: FastenalMatch | null;
  manufacturer_part_number: string;
  vendor_part_number: string;
  part_number: string;
  description: string;
  size_specification: string;
  package_quantity: string;
  label_text: string;
  confidence: number;
  review_needed: boolean;
  notes: string;
  source_bbox?: number[];
  source_identifier_bbox?: number[];
  sourcing_state?: SourcingState;
  sourcing_previous_fastenal?: string;
  sourcing_selection_id?: string;
  sourcing_lookup_id?: string;
  sourcing_lookup_token?: string;
  sourcing_target_token?: string;
  retake_attempt?: RetakeAttempt;
  retake_references?: RetakeReference[];
  was_edited?: boolean;
  is_confirmed?: boolean;
};

type SourcePhotoViewer = {
  uri: string;
  label: string;
  fallbackUri?: string;
};

type UploadApiResponse = {
  success: boolean;
  job_id?: string;
  status?: string;
  stage?: string;
  progress?: number;
  status_url?: string;
  customer?: string;
  customer_id?: number | null;
  photo_count?: number;
  message?: string;
  error?: string;
  details?: string;
};

type JobStatusApiResponse = {
  diagnostics?: Record<string, string>;
  success: boolean;
  job_id?: string;
  status?: "queued" | "processing" | "complete" | "failed" | string;
  stage?: string;
  progress?: number;
  message?: string;
  customer?: string;
  customer_id?: number | null;
  timestamp?: string;
  photo_count?: number;
  processed_photos?: number;
  result_count?: number;
  results?: RecognitionResult[];
  workbook_file?: string | null;
  download_url?: string | null;
  error?: string | null;
  details?: string | null;
};

type FinalizeApiResponse = {
  photos_pending?: boolean;
  sourcing_parts?: SourcingPart[];
  walkthrough?: { id: number } | null;
  contribution_revision?: number;
  success: boolean;
  customer?: string;
  timestamp?: string;
  result_count?: number;
  results?: RecognitionResult[];
  workbook_file?: string | null;
  download_url?: string | null;
  email_requested?: boolean;
  email_sent?: boolean;
  recipient_email?: string | null;
  email_error?: string | null;
  message?: string;
  error?: string;
  details?: string;
};

type DiscardApiResponse = {
  success: boolean;
  discarded?: boolean;
  history_saved?: boolean;
  message?: string;
  error?: string;
  details?: string;
};

type EditableFieldProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  multiline?: boolean;
  placeholder?: string;
};

function getSingleParameter(
  parameter: string | string[] | undefined
): string {
  if (Array.isArray(parameter)) {
    return parameter[0] ?? "";
  }

  return parameter ?? "";
}

function parsePhotos(
  parameter: string | string[] | undefined
): SelectedPhoto[] {
  const rawValue = getSingleParameter(parameter);

  if (!rawValue) {
    return [];
  }

  function parseValue(value: string): SelectedPhoto[] {
    const parsedValue: unknown = JSON.parse(value);

    if (!Array.isArray(parsedValue)) {
      return [];
    }

    return parsedValue
      .filter(
      (item): item is SelectedPhoto =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as SelectedPhoto).id === "string" &&
        typeof (item as SelectedPhoto).uri === "string"
      )
      .map((item) => ({
        ...item,
        location: cleanText((item as Partial<SelectedPhoto>).location),
      }));
  }

  try {
    return parseValue(decodeURIComponent(rawValue));
  } catch {
    try {
      return parseValue(rawValue);
    } catch (error) {
      console.error("Could not parse photos:", error);
      return [];
    }
  }
}

function cleanText(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }

  return String(value).trim();
}

function normalizeResult(
  value: Partial<RecognitionResult>
): RecognitionResult {
  const confidenceNumber = Number(value.confidence);

  return {
    ...value,
    customer_part_number: cleanText(value.customer_part_number),
    fastenal_part_number: cleanText(value.fastenal_part_number),
    photo: cleanText(value.photo),
    location: cleanText(value.location),
    vendor: cleanText(value.vendor),
    manufacturer: cleanText(value.manufacturer),
    manufacturer_part_number: cleanText(
      value.manufacturer_part_number
    ),
    vendor_part_number: cleanText(
      value.vendor_part_number
    ),
    part_number: cleanText(value.part_number),
    description: cleanText(value.description),
    size_specification: cleanText(
      value.size_specification
    ),
    package_quantity: cleanText(
      value.package_quantity
    ),
    label_text: cleanText(value.label_text),
    confidence: Number.isFinite(confidenceNumber)
      ? confidenceNumber
      : 0,
    review_needed:
      typeof value.review_needed === "boolean"
        ? value.review_needed
        : true,
    notes: cleanText(value.notes),
    was_edited: Boolean(value.was_edited),
    is_confirmed: Boolean(value.is_confirmed),
  };
}

function getConfidencePercent(confidence: number): number {
  if (!Number.isFinite(confidence)) {
    return 0;
  }

  if (confidence <= 1) {
    return Math.round(
      Math.max(0, Math.min(1, confidence)) * 100
    );
  }

  return Math.round(
    Math.max(0, Math.min(100, confidence))
  );
}

function applySmartConfirmation(
  result: RecognitionResult
): RecognitionResult {
  return {
    ...result,
    is_confirmed: false,
    review_needed: getReviewReasons(result).length > 0,
  };
}

function getReviewReasons(
  result: RecognitionResult
): string[] {
  const reasons: string[] = [];


  if (!cleanText(result.manufacturer)) {
    reasons.push("Manufacturer is missing");
  }

  if (!cleanText(result.description)) {
    reasons.push("Description is missing");
  }

  const hasPartNumber =
    cleanText(result.manufacturer_part_number).length > 0 ||
    cleanText(result.vendor_part_number).length > 0 ||
    cleanText(result.part_number).length > 0 || cleanText(result.customer_part_number).length > 0 || cleanText(result.fastenal_part_number).length > 0;

  if (!hasPartNumber) {
    reasons.push("Part number is missing");
  }

  if (!cleanText(result.location) || cleanText(result.location).toLowerCase() === "unassigned") reasons.push("Location is missing");
  return reasons;
}


async function preparePhotosForUpload(
  photos: SelectedPhoto[]
): Promise<SelectedPhoto[]> {
  const preparedPhotos: SelectedPhoto[] = [];
  const uploadTimestamp = Date.now();

  for (const [index, photo] of photos.entries()) {
    try {
      if (Platform.OS === "web") {
        const response = await fetch(photo.uri);
        if (!response.ok) throw new Error("Photo could not be read.");
        const blob = await response.blob();
        const bytes = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
        const tag = String.fromCharCode(...bytes);
        const format = bytes[0] === 255 && bytes[1] === 216 ? "jpeg"
          : tag.startsWith("\x89PNG\r\n\x1a\n") ? "png"
          : tag.startsWith("RIFF") && tag.slice(8) === "WEBP" ? "webp" : null;
        if (format) {
          preparedPhotos.push({ ...photo, fileSize: blob.size, mimeType: "image/" + format,
            uri: photo.uri.startsWith("data:") ? URL.createObjectURL(blob) : photo.uri,
            fileName: `inventory-photo-${uploadTimestamp}-${index + 1}.${format}` });
          continue;
        }
      }
      const converted = await ImageManipulator.manipulateAsync(
        photo.uri,
        [],
        {
          compress: 1,
          format: ImageManipulator.SaveFormat.JPEG,
        }
      );

      const fileSize = Platform.OS === "web"
        ? (await (await fetch(converted.uri)).blob()).size
        : new (await import("expo-file-system")).File(converted.uri).size;
      preparedPhotos.push({
        ...photo, fileSize,
        uri: converted.uri,
        fileName: `inventory-photo-${uploadTimestamp}-${index + 1}.jpg`,
        mimeType: "image/jpeg",
      });
    } catch (error) {
      console.warn("Photo conversion warning:", error);

      throw new Error(
        `Photo ${index + 1} could not be converted to JPEG. Please select it again and retry.`
      );
    }
  }

  return preparedPhotos;
}

function getFileName(
  photo: SelectedPhoto,
  index: number
): string {
  const existingName = cleanText(photo.fileName);

  if (existingName.includes(".")) {
    return existingName;
  }

  const mimeType = cleanText(photo.mimeType).toLowerCase();

  if (mimeType.includes("png")) {
    return `inventory-photo-${index + 1}.png`;
  }

  if (mimeType.includes("webp")) {
    return `inventory-photo-${index + 1}.webp`;
  }

  return `inventory-photo-${index + 1}.jpg`;
}

function getMimeType(photo: SelectedPhoto): string {
  const existingType = cleanText(photo.mimeType);

  if (existingType.startsWith("image/")) {
    return existingType;
  }

  const lowerName = cleanText(
    photo.fileName
  ).toLowerCase();

  if (lowerName.endsWith(".png")) {
    return "image/png";
  }

  if (lowerName.endsWith(".webp")) {
    return "image/webp";
  }

  return "image/jpeg";
}

function getSourcePhotoIndex(
  sourcePhotoName: string,
  photoCount: number
): number | null {
  const cleanedName = cleanText(sourcePhotoName);
  const numberedPhotoMatch = cleanedName.match(
    /(?:photo|image)[-_ ]*0*(\d+)/i
  );

  if (!numberedPhotoMatch) {
    return photoCount === 1 ? 0 : null;
  }

  const oneBasedIndex = Number(
    numberedPhotoMatch[1]
  );
  const zeroBasedIndex = oneBasedIndex - 1;

  if (
    !Number.isInteger(zeroBasedIndex) ||
    zeroBasedIndex < 0 ||
    zeroBasedIndex >= photoCount
  ) {
    return null;
  }

  return zeroBasedIndex;
}

function isValidEmail(email: string): boolean {
  const cleanedEmail = email.trim();

  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
    cleanedEmail
  );
}

async function readJsonResponse<T>(
  response: Response
): Promise<T> {
  const responseText = await response.text();

  try {
    return JSON.parse(responseText) as T;
  } catch {
    throw new Error(
      `The server returned an unexpected response. HTTP ${response.status}.`
    );
  }
}

function ResultField({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <View style={styles.resultField}>
      <Text style={styles.resultFieldLabel}>
        {label}
      </Text>

      <Text
        style={[
          styles.resultFieldValue,
          !value && styles.missingValue,
        ]}
      >
        {value || "Not identified"}
      </Text>
    </View>
  );
}

function EditableField({
  label,
  value,
  onChangeText,
  multiline = false,
  placeholder = "Not identified",
}: EditableFieldProps) {
  return (
    <View style={styles.editField}>
      <Text style={styles.editFieldLabel}>
        {label}
      </Text>

      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={palette.faint}
        multiline={multiline}
        textAlignVertical={multiline ? "top" : "center"}
        autoCorrect={false}
        style={[
          styles.editInput,
          multiline && styles.editInputMultiline,
        ]}
      />
    </View>
  );
}

export default function UploadScreen() {
  const goBack = useBackTo('capture');
  const { session } = useAuth();
  const recoveryRef = useRef<RecoveryDraft | null>(null);
  const completedPhotoCleanup = useRef<RecoveryDraft | null>(null);
  useEffect(() => () => { if (completedPhotoCleanup.current) cleanupRecoveryPhotos(completedPhotoCleanup.current); }, []);
  const analysisBusy = useRef(false);
  const finalizationBusy = useRef(false);
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [backendDiagnostics, setBackendDiagnostics] = useState<Record<string, string>>({});
  const [reviewLimit, setReviewLimit] = useState(40);
  const [showPhotoDetails, setShowPhotoDetails] = useState(false);
  const [removedPhotos, setRemovedPhotos] = useState<string[]>([]);

  const pendingUpload = useRef<{
    key: string;
    prepared: SelectedPhoto[];
    uploadId: string;
    uploaded: Set<number>;
  } | null>(null);

  const { width: windowWidth, height: windowHeight } =
    useWindowDimensions();
  const safeAreaInsets = useSafeAreaInsets();
  const photoViewerImageHeight = Math.max(
    windowHeight - 164,
    320
  );

  const params = useLocalSearchParams<{
    resume?: string;
    teamSessionId?: string;
    teamArea?: string;
    photos?: string | string[];
    savedDraft?: string;
    resumeJobId?: string;
    customerId?: string | string[];
    customerName?: string | string[];
    customerEmail?: string | string[];
    contactName?: string | string[];
  }>();

  const [teamSessionId, setTeamSessionId] = useState(getSingleParameter(params.teamSessionId));
  const [teamArea, setTeamArea] = useState(getSingleParameter(params.teamArea));
  const contributionRevision = useRef(0);
  const customerId = getSingleParameter(
    params.customerId
  );

  const selectedCustomerName = getSingleParameter(
    params.customerName
  );

  const selectedContactName = getSingleParameter(
    params.contactName
  );

  const uploadMounted = useRef(true);
  useEffect(() => { uploadMounted.current = true; return () => { uploadMounted.current = false; }; }, []);
  const activeKey = `active-walkthrough:${session?.user.id || ""}`;
  const photoDraftKey = draftKey(session?.user.id || "", teamSessionId ? `team:${teamSessionId}` : customerId);
  const resumeJobId = typeof params.resumeJobId === "string" ? params.resumeJobId : "";
  const [photos, setPhotos] = useState<SelectedPhoto[]>(() => parsePhotos(params.photos));
  const [capturedScans, setCapturedScans] = useState<RecognitionResult[]>([]);
  useEffect(() => {
    if (params.savedDraft !== "true" || !session) return;
    restoreGroups(photoDraftKey).then(groups => {
      setPhotos((groups || []).flatMap(group => group.photos.map((photo: any) => ({ ...photo, location: group.name }))));
      setCapturedScans(captureScanRows(groups || []).map(normalizeResult));
    }).catch(() => Alert.alert("Photos unavailable", "Return to photos and select them again."));
  }, [photoDraftKey, params.savedDraft]);

  const [walkthroughName, setWalkthroughName] =
    useState(
      selectedCustomerName || "Mobile Walkthrough"
    );

  const [recipientEmail, setRecipientEmail] =
    useState("");

  useEffect(() => {
    let isMounted = true;

    async function loadRecipientEmail() {
      try {
        const accountEmail =
          await getCurrentUserEmail();

        if (isMounted) {
          setRecipientEmail(accountEmail || "");
        }
      } catch (error) {
        console.warn(
          "Could not load signed-in user email:",
          error
        );

        if (isMounted) {
          setRecipientEmail("");
        }
      }
    }

    void loadRecipientEmail();

    return () => {
      isMounted = false;
    };
  }, []);

  const [isProcessing, setIsProcessing] =
    useState(false);

  const [nativeUploadQueued, setNativeUploadQueued] = useState(false);
  const [offerForeground, setOfferForeground] = useState(false);
  const foregroundEnabled = useRef(false);
  const foregroundTransfer = useRef<AbortController | null>(null);
  useEffect(() => {
    function stopForeground() {
      foregroundEnabled.current = false;
      foregroundTransfer.current?.abort();
    }
    const listener = AppState.addEventListener('change', state => {
      if (state !== 'active') stopForeground();
    });
    return () => { listener.remove(); stopForeground(); };
  }, []);
  const connection = useConnection();
  const [waitingForConnection, setWaitingForConnection] = useState(false);
  const [receivedPhotos, setReceivedPhotos] = useState(0);
  const [deviceSavedPhotos, setDeviceSavedPhotos] = useState(0);
  const [completionAlertToken, setCompletionAlertToken] = useState("");
  const notificationOptOut = useRef(false);
  const [notificationIssue, setNotificationIssue] = useState("");
  const [alertBusy, setAlertBusy] = useState(false);
  const backgroundTime = useRef({ total: 0, since: AppState.currentState === 'active' ? 0 : Date.now() });
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active' && backgroundTime.current.since) {
        backgroundTime.current.total += Date.now() - backgroundTime.current.since;
        backgroundTime.current.since = 0;
      } else if (state !== 'active' && !backgroundTime.current.since) backgroundTime.current.since = Date.now();
    });
    return () => sub.remove();
  }, []);

  async function toggleCompletionAlert() {
    if (alertBusy) return;
    setAlertBusy(true);
    try {
      const enabling = !completionAlertToken;
      const token = currentJobId
        ? await setCompletionAlert(currentJobId, enabling, completionAlertToken)
        : enabling ? await requestCompletionToken() : "";
      notificationOptOut.current = !enabling;
      setNotificationIssue("");
      setCompletionAlertToken(enabling ? token : "");
      if (recoveryRef.current) await checkpoint({ completionAlertToken: enabling ? token : "" });
    } catch (error) { Alert.alert("Completion notification", error instanceof Error ? error.message : "Could not update the alert. Analysis will continue."); }
    finally { setAlertBusy(false); }
  }

  const [jobProgress, setJobProgress] =
    useState(0);


  const processingProgressAnimation =
    useRef(new Animated.Value(0)).current;




  const [jobStatusMessage, setJobStatusMessage] =
    useState(
      "Uploading photos and preparing background analysis."
    );

  const [pendingPhotoJob, setPendingPhotoJob] = useState<string | null>(null);
  const [isFinalizing, setIsFinalizing] =
    useState(false);

  const [isDiscarding, setIsDiscarding] =
    useState(false);

  const [currentJobId, setCurrentJobId] =
    useState("");



  const [results, setResults] = useState<
    RecognitionResult[]
  >([]);

  const [chosenReviewMode, setReviewMode] = useState<"area" | "all" | null>(null);
  const hasScans = results.some(row => row.scanned_barcodes?.length);
  const reviewMode = chosenReviewMode ?? (hasScans ? "all" : "area");

  const [collapsedAreas, setCollapsedAreas] = useState<
    Record<string, boolean>
  >({});

  const [
    originalWorkbookUrl,
    setOriginalWorkbookUrl,
  ] = useState<string | null>(null);

  const [
    correctedWorkbookUrl,
    setCorrectedWorkbookUrl,
  ] = useState<string | null>(null);

  const [savedLayout, setSavedLayout] = useState<{id: number; parts: SourcingPart[]} | null>(null);
  const [partViewer, setPartViewer] = useState<{ title: string; photos: SourcePhotoViewer[] } | null>(null);
  const [completedCustomer, setCompletedCustomer] =
    useState("");

  const [errorMessage, setErrorMessage] =
    useState("");

  const [editingIndex, setEditingIndex] = useState<
    number | null
  >(null);

  const [editDraft, setEditDraft] =
    useState<RecognitionResult | null>(null);
  const editDraftLatest = useRef<RecognitionResult | null>(null);
  editDraftLatest.current = editDraft;
  const [reviewTask, setReviewTask] = useState<string | null>(null);

  const [emailSent, setEmailSent] =
    useState(false);

  const [emailedRecipient, setEmailedRecipient] =
    useState("");

  const [sourcePhotoError, setSourcePhotoError] = useState(false);
  const [sourcePhotoViewer, setSourcePhotoViewer] =
    useState<SourcePhotoViewer | null>(null);

  const [footerHeight, setFooterHeight] =
    useState(0);

  const scrollViewRef = useRef<ScrollView>(null);
  const photoViewerScrollRef =
    useRef<ScrollView>(null);
  const lastPhotoViewerTapTime = useRef(0);
  const photoViewerIsZoomed = useRef(false);
  const reviewSectionY = useRef(0);
  const resultCardPositions = useRef<Record<number, number>>({});

  useEffect(() => {
    let active = true;
    loadRecovery(session?.user.id).then(async saved => {
      if (!active) return;
      if (saved && ((params.resume === "1" && saved.customerId === customerId && (!teamSessionId || teamSessionId === saved.teamSessionId)) || (resumeJobId && (resumeJobId === saved.jobId || resumeJobId === saved.nativeBatchId)))) {
        if (Platform.OS === "web") {
          const groups = await restoreGroups(draftKey(session?.user.id || "", saved.teamSessionId ? `team:${saved.teamSessionId}` : saved.customerId));
          if (groups) saved.photos = groups.flatMap(group => group.photos.map((photo: SelectedPhoto) => ({ ...photo, location: group.name })));
          saved.prepared = [];
        }
        setPhotos(saved.photos);
        setCapturedScans(inScanOrder((saved.captureScans || []).map(row => normalizeResult(row as RecognitionResult))));
        recoveryRef.current = saved;
        setTeamSessionId(saved.teamSessionId || "");
        setTeamArea(saved.teamArea || "");
        contributionRevision.current = saved.contributionRevision || 0;
        if (saved.captureSaveId) captureSaveId.current = saved.captureSaveId;
        setWaitingForConnection(saved.uploadRequested === true && !saved.results.length);
        setDeviceSavedPhotos(saved.photos.length);
        setReceivedPhotos(saved.jobId ? saved.photos.length : saved.uploaded.length);
        pendingUpload.current = { key: JSON.stringify([saved.customerName, saved.customerId, saved.photos]), prepared: saved.prepared, uploadId: saved.uploadId, uploaded: new Set(saved.uploaded) };
        setCurrentJobId(saved.jobId);
        setCompletionAlertToken(saved.completionAlertToken || "");
        const restored = saved.results.map(row => normalizeResult(row as RecognitionResult));
        const ordered = inScanOrder(restored);
        setResults(ordered);
        setRemovedPhotos(saved.removedPhotos || []);
        if (saved.editDraft && typeof saved.editingIndex === "number" && restored[saved.editingIndex]) {
          setEditingIndex(ordered.indexOf(restored[saved.editingIndex]));
          setEditDraft(normalizeResult(saved.editDraft as RecognitionResult));
        }
        setCompletedCustomer(saved.customerName);
        setWalkthroughName(saved.customerName);
      }
      setRecoveryReady(true);
    }).catch(error => { if (active) { setErrorMessage(String(error)); setRecoveryReady(true); } });
    apiFetch(`${API_BASE_URL}/api/diagnostics`).then(response => response.json()).then(data => { if (active && data.success) setBackendDiagnostics(data); }).catch(() => {});
    return () => { active = false; };
  }, [session?.user.id]);

  useEffect(() => {
    if (!recoveryReady || !recoveryRef.current || isProcessing || isFinalizing) return;
    const draft = { ...recoveryRef.current, results, removedPhotos, editingIndex, editDraft };
    recoveryRef.current = draft;
    void saveRecovery(draft, session?.user.id).catch(error => setErrorMessage(`Review progress could not be saved: ${String(error)}`));
  }, [results, removedPhotos, editingIndex, editDraft, recoveryReady, isProcessing, isFinalizing]);

  async function checkpoint(overrides: Partial<RecoveryDraft> = {}) {
    const pending = pendingUpload.current;
    const draft: RecoveryDraft = { ...recoveryRef.current, version: 1, customerId, teamSessionId, teamArea, contributionRevision: contributionRevision.current, customerName: walkthroughName, contactName: selectedContactName,
      photos: recoveryRef.current?.photos || photos, captureScans: capturedScans, prepared: pending?.prepared ?? recoveryRef.current?.prepared ?? [], uploadId: pending?.uploadId ?? recoveryRef.current?.uploadId ?? "",
      uploaded: Array.from(pending?.uploaded ?? recoveryRef.current?.uploaded ?? []), jobId: recoveryRef.current?.jobId || currentJobId,
      results: recoveryRef.current?.results || results, updatedAt: new Date().toISOString(), ...overrides };
    recoveryRef.current = draft;
    await saveRecovery(draft, session?.user.id);
    setDeviceSavedPhotos(draft.photos.length);
    setReceivedPhotos(draft.jobId ? draft.photos.length : draft.uploaded.length);
  }

  const photoCount = photos.length;

  useEffect(() => {
    Animated.timing(
      processingProgressAnimation,
      {
        toValue: Math.max(
          0,
          Math.min(currentJobId ? jobProgress : (photoCount > 0 ? receivedPhotos / photoCount * 100 : 0), 100),
        ),
        duration: 450,
        useNativeDriver: false,
      },
    ).start();
  }, [
    jobProgress,
    currentJobId,
    photoCount,
    receivedPhotos,
    processingProgressAnimation,
  ]);

  const hasResults = results.length > 0;

  const photoOutcomes = useMemo(() => {
    const byPhoto = photos.map((): RecognitionResult[] => []);
    for (const row of results) {
      const index = getSourcePhotoIndex(row.photo, photos.length);
      if (index !== null) byPhoto[index].push(row);
    }
    const excluded = new Set<number | null>();
    for (const key of removedPhotos) {
      try { excluded.add(getSourcePhotoIndex(JSON.parse(key)[0], photos.length)); }
      catch { /* Older drafts may contain an invalid removal key. */ }
    }
    return photos.map((photo, index) => ({
      photo, index, rows: byPhoto[index], status: photoOutcome(byPhoto[index], excluded.has(index)),
    }));
  }, [photos, results, removedPhotos]);
  const countOutcome = (status: string) => photoOutcomes.filter(photo => photo.status === status).length;

  const duplicateRows = useMemo(() => {
    const first = new Map<string, number>();
    const duplicates = new Set<number>();
    results.forEach((row, index) => {
      const part = cleanText(row.manufacturer_part_number || row.part_number || row.vendor_part_number).toUpperCase();
      if (!part) return;
      const key = JSON.stringify([part, cleanText(row.location).toUpperCase()]);
      const previous = first.get(key);
      if (previous === undefined) first.set(key, index);
      else { duplicates.add(previous); duplicates.add(index); }
    });
    return duplicates;
  }, [results]);
  const reviewRows = useMemo(() => {
    const rows = results.map((result, index) => ({ result, index, part: undefined as SourcingPart | undefined }));
    if (!correctedWorkbookUrl || !savedLayout) return rows;
    const byId = new Map(rows.map(row => [row.result.id, row]));
    return savedLayout.parts.flatMap(part => {
      const row = part.item_ids.map(id => byId.get(id)).find(entry => entry?.result.scanned_barcodes?.length)
        ?? byId.get(part.item_ids[0]);
      return row ? [{ ...row, part }] : [];
    });
  }, [results, correctedWorkbookUrl, savedLayout]);
  const visibleReviewRows = useMemo(() => new Set(reviewRows.slice(0, reviewLimit)), [reviewRows, reviewLimit]);
  const reviewGroups = useMemo(() => {
    const groups = new Map<
      string,
      { location: string; items: typeof reviewRows }
    >();

    reviewRows.forEach(row => {
      const { result } = row;
      const location = cleanText(result.location) || "Unassigned Area";
      const existingGroup = groups.get(location);

      if (existingGroup) {
        existingGroup.items.push(row);
      } else {
        groups.set(location, {
          location,
          items: [row],
        });
      }
    });

    return Array.from(groups.values());
  }, [reviewRows]);

  function toggleAreaCollapsed(location: string) {
    setCollapsedAreas((current) => ({
      ...current,
      [location]: !current[location],
    }));
  }

  const confirmedCount = results.filter(
    (result) => result.is_confirmed
  ).length;

  const allResultsConfirmed =
    results.length > 0 &&
    confirmedCount === results.length;

  const remainingCount =
    results.length - confirmedCount;

  const firstUnconfirmedIndex = results.findIndex(
    (result) => !result.is_confirmed
  );

  const progressPercent =
    results.length > 0
      ? Math.round((confirmedCount / results.length) * 100)
      : 0;

  useEffect(() => {
    if (!currentJobId || !results.length || correctedWorkbookUrl) return;
    const timer = setTimeout(() => { void AsyncStorage.setItem(`${activeKey}:review`, JSON.stringify({ jobId: currentJobId, results, walkthroughName, recipientEmail, editingIndex, editDraft })).catch(() => {}); }, 300);
    return () => clearTimeout(timer);
  }, [results, currentJobId, correctedWorkbookUrl, activeKey, walkthroughName, recipientEmail, editingIndex, editDraft]);
  useEffect(() => {
    if (Platform.OS !== "web" || !(isProcessing || (results.length && !correctedWorkbookUrl))) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn); return () => window.removeEventListener("beforeunload", warn);
  }, [isProcessing, results.length, correctedWorkbookUrl]);
  const resumedJob = useRef("");
  useEffect(() => {
    const saved = recoveryRef.current;
    const target = resumeJobId || (params.resume === "1" && !saved?.results.length ? saved?.jobId || saved?.nativeBatchId : "");
    if (!target || !session || !recoveryReady || resumedJob.current === target) return;
    resumedJob.current = target;
    void analyzePhotos();
  }, [resumeJobId, session?.user.id, recoveryReady]);

  useEffect(() => {
    if (waitingForConnection && connection.connection === 'online' && recoveryReady && !isProcessing && !results.length && session) {
      void analyzePhotos();
    }
  }, [waitingForConnection, connection.connection, recoveryReady, isProcessing, results.length, session?.user.id]);

  function returnToPhotos() {
    if (
      isProcessing ||
      isFinalizing ||
      isDiscarding
    ) {
      Alert.alert(
        "Please wait",
        "The current operation must finish before leaving this screen."
      );
      return;
    }

    goBack();
  }

  async function analyzePhotos() {
    if (analysisBusy.current || !recoveryReady) return;
    analysisBusy.current = true;
    if (teamSessionId) {
      try {
        const response = await apiFetch(`${API_BASE_URL}/api/team-walkthroughs/${teamSessionId}/presence`, {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({area:teamArea,state:'uploading'})});
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not join the shared walkthrough.');
      } catch (error) { analysisBusy.current=false;setErrorMessage(String(error));return; }
    }

    if (!recoveryRef.current && !resumeJobId && params.resume !== "1") {
      try {
        const saved = await loadRecovery(session?.user.id);
        if (saved) {
          analysisBusy.current = false;
          Alert.alert("Unfinished walkthrough", "Resume your saved walkthrough, or replace its local recovery draft. Saved reports in History are kept.", [
            { text: "Cancel", style: "cancel" },
            { text: "Resume saved", onPress: () => router.replace({ pathname: "/upload", params: { resume: "1", teamSessionId: saved.teamSessionId || "", teamArea: saved.teamArea || "", customerId: saved.customerId, customerName: saved.customerName, contactName: saved.contactName, photos: JSON.stringify(saved.photos) } }) },
            { text: "Replace draft", style: "destructive", onPress: () => { void clearRecovery(session?.user.id).then(() => analyzePhotos()); } },
          ]);
          return;
        }
      } catch (error) { analysisBusy.current = false; setErrorMessage(String(error)); return; }
    }
    const customer =
      walkthroughName.trim() || "Mobile Walkthrough";

    if (photoCount === 0 && capturedScans.length === 0 && !resumeJobId) {
      Alert.alert(
        "No photos received",
        "Return to the previous screen and select at least one inventory photo."
      );
      analysisBusy.current = false;
      return;
    }

    if (photoCount === 0 && capturedScans.length && !resumeJobId) {
      try {
        await checkpoint({ photos: [], results: capturedScans, captureScans: capturedScans, uploadRequested: false, localCaptureReview: true });
        setResults(capturedScans); setCompletedCustomer(customer); setCurrentJobId(''); setErrorMessage('');
      } catch { setErrorMessage('The scan review could not be saved on this device. Keep this screen open and retry.'); }
      finally { analysisBusy.current = false; }
      return;
    }

    let preparedPhotos: SelectedPhoto[] = [];
    let notificationToken = completionAlertToken || recoveryRef.current?.completionAlertToken || "";

    async function uploadRequest(url: string, init: RequestInit): Promise<{
      response: Response;
      data: UploadApiResponse & { upload_id?: string };
    }> {
      for (let attempt = 0; ; attempt += 1) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 180000);
        try {
          const response = await apiFetch(url, { ...init, signal: controller.signal });
          const data = await readJsonResponse<UploadApiResponse & { upload_id?: string }>(response);
          if (!response.ok) {
            if (response.status >= 500 && attempt < 2) {
              await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
              continue;
            }
            throw new Error(data.error || data.details || `Upload returned HTTP ${response.status}.`);
          }
          return { response, data };
        } catch (error) {
          // Only transient transport failures are automatically retried.
          if (attempt >= 2 || !(error instanceof TypeError ||
              (error instanceof Error && error.name === "AbortError"))) throw error;
          await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
        } finally {
          clearTimeout(timer);
        }
      }
    }

    const privateReview = teamSessionId ? "" : JSON.stringify({ name: '', scans: recoveryRef.current?.captureScans || capturedScans });
    const recoveryMetadata = privateReview && privateReview.length <= 48000 ? { private_review: privateReview } : {};

    async function submitNativeJob(): Promise<{ response: Response; data: UploadApiResponse }> {
      let id = recoveryRef.current?.nativeBatchId || newBatchId();
      let existing = recoveryRef.current?.nativeBatchId ? await serverBatchStatus(id) : null;
      if (existing?.expired || (recoveryRef.current?.nativeBatchId && !existing && (await nativeUploadStatus(id)).uploaded?.length)) {
        await clearNativeUpload(id);
        id = newBatchId();
        existing = null;
      }
      if (existing?.result?.job_id) return { response: { ok: true } as Response, data: existing.result };
      await checkpoint({ nativeBatchId: id, completionAlertToken: notificationToken });
      // All file transfers and retries are queued natively. No JS "submit" call is required.
      const metadata = {
        ...recoveryMetadata, customer, customer_id: customerId, photo_locations: preparedPhotos.map(p => cleanText(p.location)),
        completion_token: notificationToken,
      };
      setJobStatusMessage("Preparing full-resolution photos for upload…");
      await enqueueNativeUpload(id, preparedPhotos, metadata);
      setNativeUploadQueued(true);
      let firstActivePass = true;
      let lastProgress = Date.now();
      let lastCount = existing?.uploaded_slots?.length ?? 0;
      let lastBytes = 0;
      let lastAssistedSlot: number | undefined;
      let foregroundError = "";
      let renewedNativeQueue = false;
      while (uploadMounted.current) {
        if (AppState.currentState === 'active') {
          const starting = firstActivePass;
          firstActivePass = false;
          const local = await nativeUploadStatus(id);
          if (local.jobId) return { response: { ok: true } as Response, data: { success: true, job_id: local.jobId } };
          let remote;
          try {
            // Preparation and the capacity check have finished. A new batch can
            // receive its first file ahead of metadata. A resume already has a snapshot.
            remote = starting ? existing : await serverBatchStatus(id);
          } catch (error) {
            if (!(error instanceof TypeError || (error instanceof Error && /network|connection|timed out/i.test(error.message)))) throw error;
            if (local.error) throw new Error(local.error);
            setJobStatusMessage("Reconnecting to check this upload. Your photos are saved.");
            await new Promise(resolve => setTimeout(resolve, JOB_POLL_INTERVAL_MS));
            continue;
          }
          if (!uploadMounted.current) break;
          if (remote?.expired) throw new Error("Upload expired. Resume to start a fresh upload from your saved photos.");
          if (remote?.result?.job_id) return { response: { ok: true } as Response, data: remote.result };
          // iOS captures a bearer token for each queued request. A long delay can
          // outlive that token while this screen already has a valid session.
          const staleQueueLogin = !!local.error && /sign in again|HTTP 401/i.test(local.error);
          if (staleQueueLogin && !renewedNativeQueue) {
            renewedNativeQueue = true;
            setJobStatusMessage("Resuming the saved upload with your current sign-in…");
            await enqueueNativeUpload(id, preparedPhotos, metadata);
            continue;
          }
          // If metadata arrived, a failed native photo can still use the existing batch.
          if (local.error && (!remote || !local.uploaded?.includes("metadata"))) throw new Error(local.error);
          const slots = new Set<number>(remote?.uploaded_slots ?? []);
          const count = slots.size;
          const bytes = Number(remote?.receiving_bytes) || 0;
          const ownAcknowledgement = lastAssistedSlot !== undefined && slots.has(lastAssistedSlot) ? 1 : 0;
          if (starting) {
            foregroundEnabled.current = true;
          } else if (!local.error && count > lastCount + ownAcknowledgement) {
            // iOS is delivering its own files. Let it drain the rest in parallel.
            foregroundEnabled.current = false;
          }
          lastAssistedSlot = undefined;
          if (count !== lastCount || bytes !== lastBytes) {
            lastProgress = Date.now();
            foregroundError = "";
          }
          lastCount = count;
          lastBytes = bytes;
          if (remote) setReceivedPhotos(count);
          const stalled = Date.now() - lastProgress >= 30_000;
          if (remote && !foregroundError && count < preparedPhotos.length && (stalled || staleQueueLogin)) {
            foregroundEnabled.current = true;
          }
          setOfferForeground(!!remote && count < preparedPhotos.length && (stalled || !!foregroundError || !!local.error) && !foregroundEnabled.current);
          if (foregroundEnabled.current && (starting || remote) && AppState.currentState === 'active') {
            // The iOS queue starts at the first slot. Assist from the other end.
            let slot = preparedPhotos.length - 1;
            while (slot >= 0 && slots.has(slot)) slot--;
            if (slot >= 0) {
              const controller = new AbortController();
              foregroundTransfer.current = controller;
              setOfferForeground(false);
              setJobStatusMessage(`Sending photo ${slot + 1}. Keep the app open.`);
              let timedOut = false;
              const cancelAfterIdle = () => setTimeout(() => { timedOut = true; controller.abort(); }, 120_000);
              let timer = cancelAfterIdle();
              try {
                const receipt = await sendPhotoWhileOpen(id, slot, preparedPhotos, controller.signal, percent => {
                  clearTimeout(timer);
                  timer = cancelAfterIdle();
                  setJobStatusMessage(percent < 100 ? `Sending photo ${slot + 1} · ${percent}%. Keep the app open.` : `Waiting for confirmation of photo ${slot + 1}.`);
                });
                if (timedOut) throw new Error("The connection timed out.");
                if (receipt) {
                  lastAssistedSlot = slot;
                  if (typeof receipt.uploaded === 'number') setReceivedPhotos(receipt.uploaded);
                  if (receipt.result?.job_id) return { response: { ok: true } as Response, data: receipt.result };
                }
              } catch (error) {
                foregroundEnabled.current = false;
                if (timedOut || !controller.signal.aborted) {
                  foregroundError = error instanceof Error ? error.message : "The transfer was interrupted.";
                }
              } finally {
                clearTimeout(timer);
                foregroundTransfer.current = null;
              }
              continue; // Reconcile acknowledged slots before choosing another file.
            }
          }
          const message = foregroundError ? `${foregroundError} Your upload is saved.`
            : count === preparedPhotos.length ? "All photos received. Starting analysis."
            : local.error ? "The background transfer stopped. Use the open app to send the remaining photos."
            : bytes > 0 ? `Receiving ${(bytes / 1048576).toFixed(1)} MB of photo data.`
            : stalled && remote ? "Waiting for the next photo. You can send photos with the app open."
            : stalled ? "Waiting for a connection. The upload will resume on cellular or Wi-Fi."
            : count === 0 ? "Photos are queued on your iPhone. Waiting for the first photo."
            : "Your iPhone is uploading. You can switch apps or lock your phone.";
          setJobStatusMessage(message);
        }
        await new Promise(resolve => setTimeout(resolve, JOB_POLL_INTERVAL_MS));
      }
      throw new Error("Upload continues with iOS. Resume your walkthrough to review it.");
    }

    async function submitBackgroundJob(): Promise<{
      response: Response;
      data: UploadApiResponse;
    }> {
      const pending = pendingUpload.current!;
      const reconciled = await recoverUploadSession<UploadApiResponse>({
        uploadId: pending.uploadId,
        photoCount: preparedPhotos.length,
        status: id => apiFetch(`${UPLOAD_API_URL}/${id}`),
        create: async () => {
          const { data } = await uploadRequest(UPLOAD_API_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({ photo_count: preparedPhotos.length }),
          });
          return data.upload_id || "";
        },
        checkpoint: async (id, uploaded) => {
          pending.uploadId = id;
          pending.uploaded = new Set(uploaded);
          await checkpoint();
        },
      });
      pending.uploaded = reconciled.uploaded;
      if (reconciled.result?.job_id) return { response: { ok: true } as Response, data: reconciled.result };
      const base = `${UPLOAD_API_URL}/${reconciled.uploadId}`;

      for (let index = 0; index < preparedPhotos.length; index += 1) {
        if (pending.uploaded.has(index)) continue;
        setJobStatusMessage(`Uploading photo ${index + 1} of ${preparedPhotos.length}. Keep the app open.`);
        const photo = preparedPhotos[index];
        const body = new FormData();
        if (Platform.OS === "web") {
          const source = await fetch(photo.uri);
          if (!source.ok) throw new Error("The selected photo could not be read. Select it again.");
          body.append("photo", await source.blob(), getFileName(photo, index));
        } else {
          body.append("photo", {
            uri: photo.uri, name: getFileName(photo, index), type: getMimeType(photo),
          } as unknown as Blob);
        }
        await uploadRequest(`${base}/photos/${index}`, {
          method: "POST", headers: { Accept: "application/json" }, body,
        });
        pending.uploaded.add(index);
        // Resume queries the server for acknowledged slots using the saved session ID.
        setReceivedPhotos(pending.uploaded.size);
      }
      setJobStatusMessage("All photos uploaded. Starting analysis.");
      const body = new FormData();
      if (recoveryMetadata.private_review) body.append("private_review", recoveryMetadata.private_review);
      body.append("customer", customer);
      if (customerId) body.append("customer_id", customerId);
      body.append("photo_locations", JSON.stringify(preparedPhotos.map(photo => cleanText(photo.location))));
      return uploadRequest(`${base}/submit`, {
        method: "POST", headers: { Accept: "application/json" }, body,
      });
    }

    async function waitForJobCompletion(
      statusUrl: string
    ): Promise<JobStatusApiResponse> {
      const startedAt = Date.now();
      const initialBackground = backgroundTime.current.total;

      while (true) {
        if (!uploadMounted.current) throw new Error("Analysis continues in the background. Use Resume walkthrough to return.");
        if (AppState.currentState !== 'active') {
          await new Promise(resolve => setTimeout(resolve, 1000));
          continue;
        }
        if (Date.now() - startedAt - (backgroundTime.current.total - initialBackground) > JOB_POLL_TIMEOUT_MS) {
          throw new Error(
            "The background analysis is still running after six hours. Your upload may still finish, but this screen stopped checking it."
          );
        }

        let response: Response;
        try {
          response = await apiFetch(statusUrl, {
          method: "GET",
          headers: {
            Accept: "application/json",
          },
        });

        } catch (error) {
          if (error instanceof Error && /session|sign in/i.test(error.message)) throw error;
          setJobStatusMessage("Connection interrupted. Your job is saved; reconnecting…");
          await new Promise(resolve => setTimeout(resolve, 5000));
          continue;
        }
        if (response.status >= 500) {
          await new Promise(resolve => setTimeout(resolve, 5000));
          continue;
        }
        const data =
          await readJsonResponse<JobStatusApiResponse>(
            response
          );

        if (!response.ok) {
          throw new Error(
            data.error ||
              data.details ||
              `The job status request returned HTTP ${response.status}.`
          );
        }

        const safeProgress = Math.max(
          0,
          Math.min(100, Number(data.progress) || 0)
        );

        if (data.diagnostics) setBackendDiagnostics(data.diagnostics);
        setJobProgress(safeProgress);
        setJobStatusMessage(
          data.message ||
            (data.status === "queued"
              ? "Waiting for the background worker."
              : "Analyzing inventory photos.")
        );

        if (data.status === "complete") {
          return data;
        }

        if (data.status === "failed" && data.results?.length) return data;
        if (data.status === "failed") {
          throw new Error(
            data.error ||
              data.details ||
              "The background analysis failed."
          );
        }

        await new Promise((resolve) =>
          setTimeout(resolve, JOB_POLL_INTERVAL_MS)
        );
      }
    }

    try {
      setIsProcessing(true);
      setNativeUploadQueued(false);
      setOfferForeground(false);
      foregroundEnabled.current = false;
      setReceivedPhotos(0);
      setCurrentJobId("");
      setJobProgress(0);
      setJobStatusMessage(
        "Preparing photos for upload."
      );
      if (!recoveryRef.current?.jobId) setResults([]);
      setOriginalWorkbookUrl(null);
      setCorrectedWorkbookUrl(null);
      setCompletedCustomer("");
      setErrorMessage("");
      setEmailSent(false);
      setEmailedRecipient("");

      setJobStatusMessage("Checking your connection…");
      if (!(await connection.refresh())) {
        const originals = recoveryRef.current?.photos || await retainPhotos(photos, `source-${Date.now()}`);
        await checkpoint({ photos: originals, uploadRequested: true });
        setWaitingForConnection(true);
        setJobStatusMessage('Saved on this device. Waiting for a connection to upload.');
        return;
      }
      setWaitingForConnection(false);
      await checkpoint({ uploadRequested: false });

      // Fetch permission/token while retaining originals. iOS still receives the token with its durable queue.
      const requestToken = completionAlertsSupported && !notificationOptOut.current && !notificationToken &&
        !recoveryRef.current?.nativeBatchId && !recoveryRef.current?.jobId && !resumeJobId;
      const pendingToken = requestToken ? requestCompletionToken().then(token => {
        setCompletionAlertToken(token); setNotificationIssue(""); return token;
      }).catch(error => {
        setNotificationIssue(error instanceof Error ? error.message : "Completion notifications unavailable.");
        return "";
      }) : null;
      const uploadKey = JSON.stringify([customer, customerId, photos]);
      if (!(recoveryRef.current?.jobId || resumeJobId) && (!pendingUpload.current || pendingUpload.current.key !== uploadKey || !pendingUpload.current.prepared.length)) {
        const prior = recoveryRef.current;
        const samePhotos = prior?.photos.length === photos.length && photos.every((photo, index) =>
          !!photo.id && photo.id === prior.photos[index].id && photo.location === prior.photos[index].location);
        const priorUpload = samePhotos ? prior?.uploadId || "" : "";
        const nativeBatchId = samePhotos ? prior?.nativeBatchId : undefined;
        setJobStatusMessage("Preparing originals on this device…");
        const originals = samePhotos && Platform.OS !== "web" ? prior.photos : await retainPhotos(photos, `source-${Date.now()}`, ready => {
          if (ready === 1 || ready % 5 === 0 || ready === photos.length) setJobStatusMessage(`Preparing originals · ${ready} of ${photos.length} saved`);
        });
        recoveryRef.current = { version: 1, customerId, teamSessionId, teamArea, customerName: customer, contactName: selectedContactName, captureScans: capturedScans, uploadRequested: false, photos: originals, prepared: [], uploaded: [], uploadId: priorUpload, nativeBatchId, jobId: "", results: [], updatedAt: new Date().toISOString() };
        await saveRecovery(recoveryRef.current, session?.user.id);
        preparedPhotos = nativeUploadSupported ? originals : await retainPhotos(await preparePhotosForUpload(originals), `upload-${Date.now()}`);
        recoveryRef.current = { version: 1, customerId, teamSessionId, teamArea, customerName: customer, contactName: selectedContactName, captureScans: capturedScans, uploadRequested: false, photos: originals, prepared: preparedPhotos, uploaded: [], uploadId: priorUpload, nativeBatchId, jobId: "", results: [], updatedAt: new Date().toISOString() };
        pendingUpload.current = { key: uploadKey, prepared: preparedPhotos, uploadId: priorUpload, uploaded: new Set() };
      } else {
        preparedPhotos = pendingUpload.current?.prepared || [];
      }

      setJobStatusMessage(
        "Uploading photos to Walkthrough AI."
      );

      if (pendingToken) {
        setJobStatusMessage("Checking notification permission before sending photos…");
        notificationToken = await pendingToken;
      }
      await checkpoint({ completionAlertToken: notificationToken });
      const existingJobId = recoveryRef.current?.jobId || resumeJobId;
      if (!existingJobId && !pendingUpload.current?.uploadId && !recoveryRef.current?.nativeBatchId) {
        // Native staging checks its final encoded size again before starting any transfer.
        const size = preparedPhotos.reduce((n, photo) => n + (photo.fileSize || 0), 0);
        if (size && !nativeUploadSupported) {
          await uploadRequest(API_BASE_URL + "/api/upload-capacity", {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bytes: size }),
          });
        }
      }
      const { response, data } = existingJobId
        ? { response: { ok: true } as Response, data: { success: true, job_id: existingJobId } as UploadApiResponse }
        : await (nativeUploadSupported ? submitNativeJob() : submitBackgroundJob());

      if (!response.ok || !data.success) {
        throw new Error(
          data.error ||
            data.details ||
            `The server returned HTTP ${response.status}.`
        );
      }

      const jobId = cleanText(data.job_id);
      const statusUrl =
        cleanText(data.status_url) ||
        (jobId
          ? `${API_BASE_URL}/api/jobs/${jobId}`
          : "");

      if (!jobId || !statusUrl) {
        throw new Error(
          "The server accepted the upload but did not return a valid Job ID."
        );
      }

      setCurrentJobId(jobId);
      await checkpoint({ jobId, completionAlertToken: notificationToken });
      if (notificationToken) {
        try { await setCompletionAlert(jobId, true, notificationToken); }
        catch (error) { setNotificationIssue(error instanceof Error ? error.message : "Could not register completion alert. Your analysis continues."); }
      }

      setJobStatusMessage(
        data.message ||
          "Upload received. Waiting for background analysis."
      );

      const completedJob =
        await waitForJobCompletion(statusUrl);

      if (!uploadMounted.current) return;
      const recognizedResults = Array.isArray(
        completedJob.results
      )
        ? completedJob.results
            .map(normalizeResult)
            .map(applySmartConfirmation)
        : [];

      let reviewed = (recoveryRef.current?.results || []) as RecognitionResult[];
      if (!reviewed.length && resumeJobId) {
        const raw = await AsyncStorage.getItem(`${activeKey}:review`);
        if (raw) { try { const old = JSON.parse(raw); if (old.jobId === jobId) reviewed = old.results || []; } catch {} }
      }
      const scanRows = (recoveryRef.current?.captureScans || capturedScans).map(row => normalizeResult(row as RecognitionResult)).filter(row => !removedPhotos.some(key => { try { return JSON.parse(key)[0] === row.photo; } catch { return false; } }));
      const preserved = mergeRecoveryResults(mergeCaptureScans(recognizedResults, scanRows), reviewed, removedPhotos);
      const savedDraft = recoveryRef.current;
      let recoveredIndex = savedDraft?.editingIndex ?? null;
      if (savedDraft?.editDraft && recoveredIndex !== null) {
        const original = reviewed[recoveredIndex];
        const matches = original ? preserved.flatMap((row, i) => resultKey(row) === resultKey(original) ? [i] : []) : [];
        if (matches.length !== 1) throw new Error("Reopen the saved draft to finish the pending label edit.");
        recoveredIndex = matches[0];
        setEditingIndex(recoveredIndex);
      }
      setResults(preserved);
      await checkpoint({ results: preserved, editingIndex: recoveredIndex });
      setOriginalWorkbookUrl(
        completedJob.download_url ?? null
      );
      setCompletedCustomer(
        completedJob.customer || customer
      );
      setJobProgress(100);
      setJobStatusMessage(
        completedJob.message ||
          "Inventory analysis is complete."
      );
      setErrorMessage("");

      if (recognizedResults.length === 0 && scanRows.length === 0) {
        setErrorMessage(
          "The upload completed, but no inventory products were identified. Try a clearer label photo."
        );
      }
    } catch (error) {
      if (!uploadMounted.current) return;
      console.warn("Background upload error:", error);

      const isAbortError =
        error instanceof Error &&
        error.name === "AbortError";

      const message = isAbortError
        ? "A photo upload timed out. Your completed uploads are saved on this screen. Press Analyze to resume; keep the app open."
        : error instanceof Error
        ? error.message
        : "Walkthrough AI could not analyze the photos.";

      const transportFailure = error instanceof TypeError || isAbortError || /connection|network|timed out/i.test(message);
      if (transportFailure && recoveryRef.current && !(await connection.refresh())) {
        try { await checkpoint({ uploadRequested: true }); }
        catch { setErrorMessage('Device storage could not save this queue. Keep the app open and retry.'); return; }
        setWaitingForConnection(true);
        setErrorMessage('Connection unavailable. Your photos and received uploads are saved. Upload resumes here when connected.');
      } else {
        setWaitingForConnection(false);
        try { await checkpoint({ uploadRequested: false }); } catch { /* Keep the original error visible; local recovery remains available. */ }
        setErrorMessage(message);
        Alert.alert("Analysis needs attention", message);
      }
    } finally {
      setIsProcessing(false);
      analysisBusy.current = false;
    }
  }

  const retakeBusy = useRef(false);

  async function persistReviewPatch(patch: Partial<RecognitionResult>) {
    const current = editDraftLatest.current;
    if (!current) return;
    const next = { ...current, ...patch };
    editDraftLatest.current = next;
    setEditDraft(next);
    await checkpoint({ editDraft: next, editingIndex, results, removedPhotos });
  }

  function beginEditing(index: number) {
    setEditingIndex(index);
    setEditDraft({
      ...results[index],
    });
  }

  async function retryFailedPhotos() {
    if (analysisBusy.current || !currentJobId) return;
    try {
      await checkpoint({ results });
      const response = await apiFetch(`${API_BASE_URL}/api/jobs/${currentJobId}/retry-failed`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Retry could not start.");
      await analyzePhotos();
    } catch (error) { setErrorMessage(String(error)); }
  }

  function cancelEditing() {
    if (retakeBusy.current || reviewTask) { Alert.alert("Review in progress", "Wait for the current review task before closing this item."); return; }
    setEditingIndex(null);
    setEditDraft(null);
  }

  function renderMultiPhotoPart(part: SourcingPart, result: RecognitionResult) {
    const sources = part.photos.map(photo => {
      const member = results.find(row => row.id === photo.item_id);
      const primary = member?.photo?.split(',')[0].trim() === photo.name;
      const local = primary ? resolveReviewPhoto({ photo: photo.name, photo_url: photo.uri || member?.photo_url },
        recoveryRef.current?.photos || photos) : null;
      return { ...photo, uri: local?.uri || photo.uri, fallbackUri: local?.fallbackUri, label: photo.name };
    });
    const number = part.summary.manufacturer_part_number || part.summary.vendor_part_number || result.part_number;
    return <View key={result.id} style={styles.resultCard}>
      <Text style={styles.areaReviewTitle}>{part.summary.description || 'Inventory item'}</Text>
      {!!number && <Text selectable style={styles.reviewProgressText}>{number}</Text>}
      <FastenalPart match={part.fastenal_match} />
      <ScannedBarcodes scans={result.scanned_barcodes} />
      <PartPhotoStrip photos={sources} onSelect={photo => {
        if (sources.every(source => source.uri) && photo.uri) {
          setPartViewer({ title: number || part.summary.description || 'Item photos',
            photos: sources.map(source => ({ ...source, uri: source.uri! })) });
          setSourcePhotoError(false);
          photoViewerIsZoomed.current = false;
          lastPhotoViewerTapTime.current = 0;
          setSourcePhotoViewer({ ...photo, uri: photo.uri });
        } else if (savedLayout) {
          router.push({ pathname: '/walkthrough-detail', params: {
            walkthroughId: String(savedLayout.id), itemId: String(photo.item_id), photoName: photo.name } });
        }
      }} />
      {part.item_ids.map(id => {
        const index = results.findIndex(row => row.id === id);
        return index >= 0 && <Pressable key={id} accessibilityRole="button" onPress={() => beginEditing(index)}
          style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text style={styles.reviewProgressText}>Edit {part.item_ids.length > 1 ? results[index].photo : 'item'}</Text>
        </Pressable>;
      })}
    </View>;
  }

  function viewSourcePhoto(
    result: RecognitionResult
  ) {
    const source = resolveReviewPhoto(result, recoveryRef.current?.photos || photos);
    if (!source) {
      Alert.alert(isScanReference(result.photo) ? 'Barcode-only item' : 'Source photo unavailable',
        isScanReference(result.photo) ? 'No label photo was attached to this scan.' : 'The source photo is unavailable on this device. Open this walkthrough in customer History to check its saved photos.');
      return;
    }
    setSourcePhotoError(false);
    setPartViewer({ title: result.manufacturer_part_number || result.vendor_part_number || result.part_number || result.description || source.label, photos: [source] });
    setSourcePhotoViewer(source);
    lastPhotoViewerTapTime.current = 0;
    photoViewerIsZoomed.current = false;
  }

  function handlePhotoViewerTap() {
    const currentTapTime = Date.now();
    const elapsedSinceLastTap =
      currentTapTime -
      lastPhotoViewerTapTime.current;

    lastPhotoViewerTapTime.current =
      currentTapTime;

    if (
      elapsedSinceLastTap <= 0 ||
      elapsedSinceLastTap > 320
    ) {
      return;
    }

    lastPhotoViewerTapTime.current = 0;

    const shouldZoomIn =
      !photoViewerIsZoomed.current;
    const zoomScale = shouldZoomIn ? 2.5 : 1;
    const targetWidth =
      windowWidth / zoomScale;
    const targetHeight =
      photoViewerImageHeight / zoomScale;

    photoViewerScrollRef.current?.scrollResponderZoomTo(
      {
        x: shouldZoomIn
          ? (windowWidth - targetWidth) / 2
          : 0,
        y: shouldZoomIn
          ? (photoViewerImageHeight - targetHeight) /
            2
          : 0,
        width: targetWidth,
        height: targetHeight,
        animated: true,
      }
    );

    photoViewerIsZoomed.current = shouldZoomIn;
  }

  function requestRemoveEditedResult() {
    if (editingIndex === null || !editDraft) {
      return;
    }

    const resultIndex = editingIndex;
    const resultName =
      cleanText(editDraft.manufacturer_part_number) ||
      cleanText(editDraft.vendor_part_number) ||
      cleanText(editDraft.part_number) ||
      cleanText(editDraft.description) ||
      `Item ${resultIndex + 1}`;

    Alert.alert(
      "Remove false result?",
      `${resultName} will be removed from this walkthrough and will not appear in the finalized report.`,
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Remove Result",
          style: "destructive",
          onPress: () => {
            setRemovedPhotos(current => [...current, resultKey(results[resultIndex] || editDraft)]);
            setResults((currentResults) =>
              currentResults.filter(
                (_result, index) =>
                  index !== resultIndex
              )
            );

            setCorrectedWorkbookUrl(null);
            setEmailSent(false);
            setEmailedRecipient("");
            cancelEditing();
          },
        },
      ]
    );
  }

  function updateDraft(
    field: keyof RecognitionResult,
    value: string
  ) {
    setEditDraft((currentDraft) => {
      if (!currentDraft) {
        return currentDraft;
      }

      return {
        ...currentDraft,
        [field]: value,
        fastenal_match: ["manufacturer", "manufacturer_part_number", "vendor", "vendor_part_number", "description", "size_specification", "fastenal_part_number"].includes(field) ? null : currentDraft.fastenal_match,
      };
    });
  }

  function saveEditedResult(andNext = false) {
    if (editingIndex === null || !editDraft) {
      return;
    }

    if (retakeBusy.current || reviewTask) { Alert.alert("Review in progress", "Wait for the current review task before saving this item."); return; }

    const finalPartNumber =
      cleanText(editDraft.part_number);

    const updatedResult: RecognitionResult = {
      ...editDraft,
      location: cleanText(editDraft.location),
      vendor: cleanText(editDraft.vendor),
      manufacturer: cleanText(
        editDraft.manufacturer
      ),
      manufacturer_part_number: cleanText(
        editDraft.manufacturer_part_number
      ),
      vendor_part_number: cleanText(
        editDraft.vendor_part_number
      ),
      part_number: finalPartNumber,
      description: cleanText(
        editDraft.description
      ),
      size_specification: cleanText(
        editDraft.size_specification
      ),
      package_quantity: cleanText(
        editDraft.package_quantity
      ),
      label_text: cleanText(
        editDraft.label_text
      ),
      notes: cleanText(editDraft.notes),
      was_edited: true,
      is_confirmed: false,
      review_needed: getReviewReasons(editDraft).length > 0,
    };

    setResults((currentResults) =>
      currentResults.map((result, index) =>
        index === editingIndex
          ? updatedResult
          : result
      )
    );

    setCorrectedWorkbookUrl(null);
    setEmailSent(false);
    setEmailedRecipient("");

    if (andNext) {
      const nextIndex = results.findIndex((result, index) => index > editingIndex && getReviewReasons(result).length > 0);
      const wrapped = nextIndex >= 0 ? nextIndex : results.findIndex((result, index) => index !== editingIndex && getReviewReasons(result).length > 0);
      if (wrapped >= 0) { beginEditing(wrapped); return; }
    }
    cancelEditing();
  }

  function scrollToResult(index: number) {
    const cardY = resultCardPositions.current[index];

    if (typeof cardY === "number") {
      scrollViewRef.current?.scrollTo({
        y: Math.max(cardY - 150, 0),
        animated: true,
      });
      return;
    }

    scrollViewRef.current?.scrollTo({
      y: Math.max(reviewSectionY.current - 24, 0),
      animated: true,
    });
  }

  const captureSaveId = useRef(Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) + '-' + Math.random().toString(36).slice(2));
  const autosaveAttempt = useRef('');
  useEffect(() => {
    if (!results.length || isProcessing || isFinalizing || isDiscarding || reviewTask || editingIndex !== null) return;
    const snapshot = JSON.stringify(results);
    if (snapshot === autosaveAttempt.current) return;
    const timer = setTimeout(() => {
      autosaveAttempt.current = snapshot;
      void finalizeWalkthrough(false, true);
    }, 700);
    return () => clearTimeout(timer);
  }, [results, isProcessing, isFinalizing, isDiscarding, reviewTask, editingIndex]);

  async function reloadTeamContribution() {
    try {
      const key = currentJobId || `scan-${captureSaveId.current}`;
      const response = await apiFetch(`${API_BASE_URL}/api/team-walkthroughs/${teamSessionId}/contributions/${encodeURIComponent(key)}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Saved contribution unavailable.');
      const saved = data.results.map(normalizeResult);
      contributionRevision.current = data.contribution_revision;
      autosaveAttempt.current = JSON.stringify(saved);
      setResults(saved);setErrorMessage('');
      await checkpoint({results:saved,contributionRevision:data.contribution_revision});
    } catch (error) {setErrorMessage(String(error));}
  }

  async function finalizeWalkthrough(
    sendEmail: boolean, automatic = false
  ): Promise<string | null> {
    if (finalizationBusy.current) return null;
    const cleanedRecipient =
      recipientEmail.trim();

    if (sendEmail && !cleanedRecipient) {
      Alert.alert(
        "Account email unavailable",
        "WalkthroughAI could not load your signed-in account email. Return to Account and confirm your sign-in email before emailing the report."
      );
      return null;
    }

    if (
      sendEmail &&
      !isValidEmail(cleanedRecipient)
    ) {
      Alert.alert(
        "Invalid email address",
        "Enter a complete email address, such as name@example.com."
      );
      return null;
    }

    finalizationBusy.current = true;
    try {
      setIsFinalizing(true);
      setErrorMessage("");

      if (!currentJobId && recoveryRef.current) await checkpoint({ captureSaveId: captureSaveId.current });
      const response = await apiFetch(
        teamSessionId ? `${API_BASE_URL}/api/team-walkthroughs/${teamSessionId}/contributions` : FINALIZE_API_URL,
        {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            customer:
              completedCustomer ||
              walkthroughName.trim() ||
              "Mobile Walkthrough",
            customer_id: customerId || null,
            contact_name: selectedContactName || null,
            recipient_email: sendEmail
              ? cleanedRecipient
              : null,
            send_email: sendEmail,
            job_id: currentJobId || null,
            capture_id: captureSaveId.current,
            contribution_revision: contributionRevision.current,
            results,
          }),
        }
      );

      const data =
        await readJsonResponse<FinalizeApiResponse>(
          response
        );

      setPendingPhotoJob(data.photos_pending ? currentJobId : null);
      if (!response.ok || !data.success) {
        throw new Error(
          data.error ||
            data.details ||
            `The server returned HTTP ${response.status}.`
        );
      }

      const finalizedResults = Array.isArray(
        data.results
      )
        ? data.results.map(row => normalizeResult({ ...row, photo_url: row.photo_url || results.find(previous => previous.photo === row.photo)?.photo_url }))
        : results;

      if (typeof data.contribution_revision === "number") { contributionRevision.current = data.contribution_revision; if (recoveryRef.current) await checkpoint({contributionRevision:data.contribution_revision,results:finalizedResults}); }
      autosaveAttempt.current = JSON.stringify(finalizedResults);
      setResults(finalizedResults);
      setSavedLayout(data.sourcing_parts && data.walkthrough ? { id: data.walkthrough.id, parts: data.sourcing_parts } : null);
      // Keep source bytes available while this completed report remains on screen.
      const viewerPhotos = recoveryRef.current?.photos || photos;
      setPhotos(viewerPhotos as SelectedPhoto[]);
      setCorrectedWorkbookUrl(data.download_url ?? null);
      try {
        const retained = await clearRecovery(session?.user.id, true);
        if (retained) completedPhotoCleanup.current = retained;
      } catch {
        setErrorMessage("Your report is saved in History, but this device could not clear its local draft. Open History to use the saved report.");
      }
      recoveryRef.current = null;
      await AsyncStorage.multiRemove([activeKey, `${activeKey}:review`]).catch(() => {});
      await writeDraft(photoDraftKey, null).catch(() => {});
      if (session) await saveCaptureDraft(session.user.id, { customerId, teamSessionId, teamArea, customerName: walkthroughName, contactName: selectedContactName, photoCount: 0 }).catch(() => {});

      if (sendEmail && data.email_sent) {
        setEmailSent(true);
        setEmailedRecipient(
          data.recipient_email ||
            cleanedRecipient
        );

        Alert.alert(
          "Workbook emailed",
          `The corrected workbook was sent to ${
            data.recipient_email ||
            cleanedRecipient
          }.`,
          [
            {
              text: "Done",
              onPress: () => {
                router.replace("/");
              },
            },
            {
              text: "Open Workbook",
              onPress: async () => {
                if (data.download_url) {
                  await openDownloadAddress(
                    data.download_url
                  );
                }
              },
            },
          ]
        );
      } else if (sendEmail) {
        setEmailSent(false);
        setEmailedRecipient("");

        Alert.alert(
          "Email not sent",
          "The report is ready, but the email could not be delivered. You can open the report now or try emailing it again later.",
          [
            {
              text: "OK",
              style: "cancel",
            },
            {
              text: "Open Report",
              onPress: async () => {
                if (data.download_url) {
                  await openDownloadAddress(
                    data.download_url
                  );
                }
              },
            },
          ]
        );
      } else {
        setEmailSent(false);
        setEmailedRecipient("");
      }

      return data.download_url ?? null;
    } catch (error) {
      console.error(
        "Finalize walkthrough error:",
        error
      );

      const message =
        error instanceof Error
          ? error.message
          : sendEmail
            ? "The corrected workbook could not be finalized or emailed."
            : "The corrected workbook could not be finalized.";

      setErrorMessage(message);

      if (!automatic) Alert.alert(
        error instanceof Error && error.name === "FinalizationPendingError"
          ? "Save status not confirmed" : "Finalization failed",
        message
      );

      return null;
    } finally {
      finalizationBusy.current = false;
      setIsFinalizing(false);
    }
  }


  async function discardWalkthrough() {
    if (!currentJobId && recoveryRef.current?.localCaptureReview) {
      await clearRecovery(session?.user.id);
      await writeDraft(photoDraftKey, null);
      if (session) await saveCaptureDraft(session.user.id, { customerId, teamSessionId, teamArea, customerName: walkthroughName, contactName: selectedContactName, photoCount: 0 });
      recoveryRef.current = null; setResults([]); router.replace('/'); return;
    }
    if (!currentJobId) {
      Alert.alert(
        "Cannot discard results",
        "The original analysis Job ID is unavailable. Return home without publishing, then try another walkthrough."
      );
      return;
    }

    try {
      setIsDiscarding(true);
      setErrorMessage("");

      const response = await apiFetch(
        `${API_BASE_URL}/api/jobs/${encodeURIComponent(
          currentJobId
        )}/discard`,
        {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            reason: "Cancelled from mobile review",
          }),
        }
      );

      const data =
        await readJsonResponse<DiscardApiResponse>(
          response
        );

      if (!response.ok || !data.success) {
        throw new Error(
          data.error ||
            data.details ||
            `The server returned HTTP ${response.status}.`
        );
      }

      recoveryRef.current = null;
      await clearRecovery(session?.user.id);
      await AsyncStorage.multiRemove([activeKey, `${activeKey}:review`]).catch(() => {});
      await writeDraft(photoDraftKey, null).catch(() => {});
      if (session) await saveCaptureDraft(session.user.id, { customerId, teamSessionId, teamArea, customerName: walkthroughName, contactName: selectedContactName, photoCount: 0 }).catch(() => {});
      setResults([]);
      setCorrectedWorkbookUrl(null);
      setEmailSent(false);
      setEmailedRecipient("");
      router.replace("/");
    } catch (error) {
      console.error(
        "Discard walkthrough error:",
        error
      );

      const message =
        error instanceof Error
          ? error.message
          : "The results could not be discarded.";

      setErrorMessage(message);

      Alert.alert(
        "Discard failed",
        `${message} Nothing was published or emailed.`
      );
    } finally {
      setIsDiscarding(false);
    }
  }

  function confirmDiscardWalkthrough() {
    if (isProcessing || isFinalizing || isDiscarding) {
      return;
    }

    Alert.alert(
      "Don’t publish results",
      "Discard these results and return home?",
      [
        {
          text: "Keep Reviewing",
          style: "cancel",
        },
        {
          text: "Discard Results",
          style: "destructive",
          onPress: () => {
            void discardWalkthrough();
          },
        },
      ]
    );
  }

  async function openDownloadAddress(
    url: string
  ) {
    try {
      const supported =
        await Linking.canOpenURL(url);

      if (!supported) {
        Alert.alert(
          "Cannot open workbook",
          "Your phone could not open the Excel download address."
        );
        return;
      }

      await Linking.openURL(url);
    } catch (error) {
      console.error(
        "Workbook opening error:",
        error
      );

      Alert.alert(
        "Cannot open workbook",
        "The Excel workbook could not be opened."
      );
    }
  }

  async function viewReportImmediately() {
    if (correctedWorkbookUrl) {
      await openDownloadAddress(correctedWorkbookUrl);
      return;
    }

    const downloadUrl =
      await finalizeWalkthrough(false);

    if (downloadUrl) {
      await openDownloadAddress(downloadUrl);
    }
  }

  async function openCorrectedWorkbook() {
    if (!correctedWorkbookUrl) {
      Alert.alert(
        "Corrected workbook unavailable",
        "Save the inventory first."
      );
      return;
    }

    await openDownloadAddress(
      correctedWorkbookUrl
    );
  }

  async function openOriginalWorkbook() {
    if (!originalWorkbookUrl) {
      Alert.alert(
        "Original workbook unavailable",
        "No original AI workbook link was returned."
      );
      return;
    }

    await openDownloadAddress(
      originalWorkbookUrl
    );
  }

  function startOver() {
    if (
      isProcessing ||
      isFinalizing ||
      isDiscarding
    ) {
      return;
    }

    router.replace("/");
  }

  return (
    <WorkspaceScreen style={styles.safeArea} onNavigationBlocked={isProcessing || isFinalizing || isDiscarding ? returnToPhotos : undefined}>
      <KeyboardAvoidingView
        behavior={
          Platform.OS === "ios"
            ? "padding"
            : undefined
        }
        style={styles.keyboardAvoidingView}
      >
        <View style={styles.screen}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            disabled={
              isProcessing ||
              isFinalizing ||
              isDiscarding
            }
            onPress={returnToPhotos}
            style={({ pressed }) => [
              styles.backButton,
              pressed &&
                !isProcessing &&
                !isFinalizing &&
                !isDiscarding &&
                styles.buttonPressed,
              (isProcessing ||
                isFinalizing ||
                isDiscarding) &&
                styles.disabledButton,
            ]}
          >
            <Text style={styles.backArrow}>
              ←
            </Text>

            <Text style={styles.backText}>
              Back
            </Text>
          </Pressable>
        </View>

        <ScrollView
          ref={scrollViewRef}
          style={styles.scrollView}
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingBottom:
                isProcessing ? 24 : footerHeight > 0
                  ? footerHeight + 24
                  : 280,
            },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {!hasResults && !isProcessing && <View style={{ backgroundColor: palette.tint, borderRadius: 12, padding: 12, marginBottom: 12 }}>
            <Text accessibilityLiveRegion="polite" style={{ color: palette.ink, fontSize: 13 }}>
              {deviceSavedPhotos || (params.savedDraft === 'true' ? photoCount : 0)} saved on device · {receivedPhotos} received by server
            </Text>
            <Text style={{ color: palette.muted, fontSize: 12, marginTop: 4 }}>{waitingForConnection ? 'Waiting for connection. Upload resumes while this screen is open; reopen Resume walkthrough after closing the app.' : connection.connection === 'offline' ? 'Connection unavailable. You can save and queue these photos.' : 'Photos stay on this device until you finish or discard this walkthrough.'}</Text>
            {waitingForConnection && <Pressable accessibilityRole="button" onPress={() => { setWaitingForConnection(false); void checkpoint({ uploadRequested: false }); }} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: palette.link }}>Pause queued upload</Text></Pressable>}
          </View>}
          {!hasResults && !isProcessing && (
            <>
              <View style={styles.uploadCard}>
                <View
                  style={
                    styles.uploadIconContainer
                  }
                >
                  <Text style={styles.uploadIcon}>
                    ☁️
                  </Text>

                  <Text style={styles.uploadArrow}>
                    ↑
                  </Text>
                </View>

                <Text style={styles.title}>
                  {photoCount === 0 && capturedScans.length > 0 ? "Scans ready to save" : photoCount > 0
                    ? "Ready for Recognition"
                    : "No Photos Received"}
                </Text>

                <Text style={styles.description}>
                  {photoCount === 0 && capturedScans.length > 0 ? `${capturedScans.length} scans saved on this device. Review product details before saving.` : photoCount > 0
                    ? `${photoCount} ${
                        photoCount === 1
                          ? "photo is"
                          : "photos are"
                      } ready to be analyzed.`
                    : "Return to the photo screen and select at least one image."}
                </Text>
              </View>

              <View style={styles.nameSection}>
                <Text style={styles.nameLabel}>
                  Selected customer
                </Text>

                <TextInput
                  value={walkthroughName}
                  onChangeText={
                    setWalkthroughName
                  }
                  editable={false}
                  placeholder="Select a customer first"
                  placeholderTextColor={palette.faint}
                  autoCapitalize="words"
                  style={[
                    styles.nameInput,
                    styles.nameInputDisabled,
                  ]}
                />

                {selectedContactName ? (
                  <Text style={styles.selectedCustomerDetail}>
                    Contact: {selectedContactName}
                  </Text>
                ) : null}
              </View>

              {photoCount > 0 && (
                <View
                  style={styles.previewSection}
                >
                  <View
                    style={styles.previewHeader}
                  >
                    <View
                      style={
                        styles.previewHeaderText
                      }
                    >
                      <Text
                        style={styles.previewTitle}
                      >
                        Photos to Analyze
                      </Text>

                      <Text
                        style={
                          styles.previewSubtitle
                        }
                      >
                        Check that every label is
                        readable.
                      </Text>
                    </View>

                    <View
                      style={styles.countBadge}
                    >
                      <Text
                        style={
                          styles.countBadgeText
                        }
                      >
                        {photoCount}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.photoGrid}>
                    {photos.map(
                      (photo, index) => (
                        <View
                          key={photo.id}
                          style={
                            styles.photoCard
                          }
                        >
                          <Image
                            source={{
                              uri: photo.uri,
                            }}
                            style={
                              styles.photoImage
                            }
                            resizeMode="cover"
                          />

                          <View
                            style={
                              styles.photoOverlay
                            }
                          >
                            <Text
                              style={
                                styles.photoNumber
                              }
                            >
                              Photo {index + 1}
                            </Text>
                          </View>
                        </View>
                      )
                    )}
                  </View>
                </View>
              )}
            </>
          )}

          {isProcessing && (
            <View style={styles.processingCard}>
              <ActivityIndicator size="small" color={palette.link} />
              <Text style={styles.processingTitle}>
                {currentJobId ? "Analyzing inventory" : "Uploading photos"}
              </Text>
              <Text accessibilityLiveRegion="polite" style={styles.processingNote}>
                {currentJobId ? `${jobProgress}% complete` : receivedPhotos === 0 ? jobStatusMessage : `${receivedPhotos} of ${photoCount} photos uploaded`}
              </Text>
              <View accessibilityRole="progressbar"
                accessibilityLabel={currentJobId ? "Analysis progress" : "Upload progress"}
                accessibilityValue={{ min: 0, max: 100, now: Math.max(0, Math.min(100, currentJobId ? jobProgress : photoCount > 0 ? receivedPhotos / photoCount * 100 : 0)) }}
                style={styles.processingProgressTrack}>
                <Animated.View style={[styles.processingProgressFill, {
                  width: processingProgressAnimation.interpolate({
                    inputRange: [0, 100], outputRange: ["0%", "100%"], extrapolate: "clamp",
                  }),
                }]} />
              </View>
              <Text style={styles.processingKeepOpenText}>
                {currentJobId
                  ? "You can leave this screen. Analysis continues in the background."
                  : receivedPhotos === 0 ? `${photoCount} photos in this upload` : jobStatusMessage}
              </Text>
              {!currentJobId && offerForeground && <Pressable accessibilityRole="button" onPress={() => {
                foregroundEnabled.current = true;
                setOfferForeground(false);
                setJobStatusMessage("Checking which photos still need to upload…");
              }} style={{ minHeight: 44, justifyContent: "center", marginTop: 8 }}>
                <Text style={{ color: palette.link, fontWeight: "700" }}>Upload with app open</Text>
              </Pressable>}
              {notificationIssue ? <Text style={{ color: palette.warning, marginTop: 12 }}>{notificationIssue}</Text> : null}
              {Boolean(currentJobId) && completionAlertsSupported && <Pressable accessibilityRole="button" disabled={alertBusy} onPress={() => void toggleCompletionAlert()} style={{ minHeight: 44, justifyContent: "center", marginTop: 8 }}>
                <Text style={{ color: palette.link, textAlign: "center" }}>{alertBusy ? "Updating…" : completionAlertToken ? "Notifications on · Turn off" : "Notify me when finished"}</Text>
              </Pressable>}
              {(currentJobId || nativeUploadQueued) && <Pressable accessibilityRole="button" onPress={() => router.replace("/")} style={{ minHeight: 44, justifyContent: "center", marginTop: 8 }}>
                <Text style={{ color: palette.link, fontWeight: "700", textAlign: "center" }}>Continue in background</Text>
              </Pressable>}
            </View>
          )}

          {isFinalizing && (
            <View style={styles.processingCard}>
              <ActivityIndicator
                size="large"
                color={palette.muted}
              />

              <Text
                style={styles.processingTitle}
              >
                Saving inventory
              </Text>

              <Text
                style={styles.processingText}
              >
                {currentJobId && !teamSessionId
                  ? "Saving the Excel report and original photos. Large photo sets can take a few minutes."
                  : "Saving the reviewed inventory."}
              </Text>

              <Text
                style={styles.processingNote}
              >
                Please keep this screen open.
              </Text>
            </View>
          )}

          {!isProcessing &&
            !isFinalizing &&
            Boolean(errorMessage) && (
              <View style={styles.errorCard}>
                <Text style={styles.errorIcon}>
                  !
                </Text>

                <View
                  style={
                    styles.errorTextContainer
                  }
                >
                  <Text
                    style={styles.errorTitle}
                  >
                    Attention needed
                  </Text>

                  <Text
                    style={styles.errorText}
                  >
                    {errorMessage}
                  </Text>
                </View>
              </View>
            )}

          {hasResults &&
            !isProcessing &&
            !isFinalizing && (
              <View style={styles.resultsSection}>
                <Text style={styles.completedTitle}>{pendingPhotoJob && pendingPhotoJob === currentJobId && errorMessage ? 'Excel ready · photos pending' : correctedWorkbookUrl ? 'Inventory saved' : errorMessage ? 'Inventory not saved yet' : 'Saving inventory…'}</Text>
                <Text style={styles.completedText}>{reviewRows.length} items · Edit any item or open its photo. Missing details do not block saving.</Text>
                    {photoCount > 0 && <View style={styles.reviewProgressCard}>
                      <Text style={styles.reviewProgressTitle}>Photo accounting</Text>
                      <Text style={styles.reviewProgressText}>{photoCount} submitted · {countOutcome("Ready to review") + countOutcome("Confirmed")} captured · {countOutcome("Needs retake / review")} need a clearer label · {countOutcome("Failed / missing")} failed/missing · {countOutcome("Excluded after review")} excluded</Text>
                      {(showPhotoDetails ? photoOutcomes : []).map(({ photo, index, rows, status }) => {
                        const failed = status === "Failed / missing";
                        return <Pressable key={photo.id} accessibilityRole="button" onPress={() => rows[0] ? beginEditing(results.indexOf(rows[0])) : Alert.alert("Missing result", "Retry failed photos, or select this photo again.")}>
                          <Text style={[styles.reviewProgressText, { color: failed ? palette.danger : palette.ink, paddingVertical: 5 }]}>Photo {index + 1} · {status === "Ready to review" || status === "Confirmed" ? "Captured" : status === "Needs retake / review" ? "Part number not captured" : status === "Excluded after review" ? "Excluded" : status}</Text>
                        </Pressable>;
                      })}
                      <Pressable accessibilityRole="button" accessibilityState={{ expanded: showPhotoDetails }} style={{ minHeight: 44, justifyContent: "center" }} onPress={() => setShowPhotoDetails(value => !value)}><Text style={{ color: palette.link, paddingVertical: 8 }}>{showPhotoDetails ? "Collapse photo details" : "View every photo"}</Text></Pressable>
                      {countOutcome("Failed / missing") > 0 ? <Pressable accessibilityRole="button" style={{ minHeight: 44, justifyContent: "center" }} disabled={isProcessing} onPress={() => void retryFailedPhotos()}><Text style={{ color: palette.link, paddingVertical: 12 }}>Retry failed photos only</Text></Pressable> : null}
                    </View>}

                <View
                  onLayout={(event) => {
                    reviewSectionY.current =
                      event.nativeEvent.layout.y;
                  }}
                  style={styles.resultsHeader}
                >
                  <View>
                    <Text style={styles.resultsTitle}>
                      Inventory
                    </Text>
                    <Text style={styles.resultsSubtitle}>
                      {reviewMode === "area"
                        ? `${reviewGroups.length} ${reviewGroups.length === 1 ? "area" : "areas"}`
                        : `${reviewRows.length} ${reviewRows.length === 1 ? "item" : "items"}`}
                    </Text>
                  </View>

                  <View style={styles.reviewModeToggle}>
                    <Pressable accessibilityRole="button"
                      onPress={() => setReviewMode("area")}
                      style={[
                        styles.reviewModeOption,
                        reviewMode === "area" && styles.reviewModeOptionActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.reviewModeText,
                          reviewMode === "area" && styles.reviewModeTextActive,
                        ]}
                      >
                        By Area
                      </Text>
                    </Pressable>

                    <Pressable accessibilityRole="button"
                      onPress={() => setReviewMode("all")}
                      style={[
                        styles.reviewModeOption,
                        reviewMode === "all" && styles.reviewModeOptionActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.reviewModeText,
                          reviewMode === "all" && styles.reviewModeTextActive,
                        ]}
                      >
                        {hasScans ? "Scan order" : "All"}
                      </Text>
                    </Pressable>
                  </View>
                </View>

                {reviewMode === "area"
                  ? reviewGroups.map((group) => {
                      const isCollapsed = Boolean(collapsedAreas[group.location]);
                      const confirmedInArea = group.items.filter(
                        ({ result }) => result.is_confirmed
                      ).length;

                      return (
                        <View key={group.location} style={styles.areaReviewSection}>
                          <Pressable accessibilityRole="button"
                            onPress={() => toggleAreaCollapsed(group.location)}
                            style={({ pressed }) => [
                              styles.areaReviewHeader,
                              pressed && styles.buttonPressed,
                            ]}
                          >
                            <View style={styles.areaReviewTitleRow}>
                              <View style={styles.areaIcon}>
                                <Text style={styles.areaIconText}>⌖</Text>
                              </View>
                              <View style={styles.areaReviewTitleContainer}>
                                <Text style={styles.areaReviewTitle}>
                                  {group.location}
                                </Text>
                                <Text style={styles.areaReviewMeta}>
                                  {group.items.length} {group.items.length === 1 ? "item" : "items"}
                                </Text>
                              </View>
                            </View>
                            <Text style={styles.areaChevron}>
                              {isCollapsed ? "+" : "−"}
                            </Text>
                          </Pressable>

                          {!isCollapsed && (
                            <View style={styles.areaReviewItems}>
                {group.items.filter(row => visibleReviewRows.has(row)).map(
                  ({ result, index, part }) => {
                    if (part && part.photos.length > 1) return renderMultiPhotoPart(part, result);
                    const confidence =
                      getConfidencePercent(
                        result.confidence
                      );

                    const displayedPartNumber =
                      result.manufacturer_part_number ||
                      result.part_number;

                    const reviewReasons = getReviewReasons(result);
                    if (duplicateRows.has(index)) reviewReasons.push("Possible repeated part in this area. Compare labels before removing a duplicate. Package size is not a stock count.");

                    return (
                      <View
                        key={`${result.photo}-${index}`}
                        onLayout={(event) => {
                          resultCardPositions.current[index] =
                            event.nativeEvent.layout.y +
                            reviewSectionY.current;
                        }}
                        style={[
                          styles.resultCard,
                          getReviewReasons(result).length > 0 && styles.resultCardNeedsReview,
                          false && styles.resultCardConfirmed,
                        ]}
                      >
                        <InventoryItemSummary
                          fastenalMatch={part ? part.fastenal_match : result.fastenal_match}
                          title={result.description || 'Inventory item'}
                          identifier={displayedPartNumber || result.vendor_part_number || result.customer_part_number || result.fastenal_part_number || result.scanned_barcodes?.[0]?.value || ''}
                          identifierLabel={displayedPartNumber || result.vendor_part_number || result.customer_part_number || result.fastenal_part_number ? 'Part number' : 'Scanned code'}
                          photoUri={resolveReviewPhoto(result, recoveryRef.current?.photos || photos)?.uri}
                          scans={result.scanned_barcodes}
                          quantity={result.scanned_barcodes?.length === 1 ? result.scanned_barcodes[0].quantity : undefined}
                          location={result.location}
                          status={reviewReasons.length ? 'Missing details' : correctedWorkbookUrl ? 'Saved' : 'Saving'}
                          onPhoto={() => viewSourcePhoto(result)}
                        >
                        {reviewReasons.length > 0 && (
                            <View
                              style={
                                styles.reviewReasonCard
                              }
                            >
                              <Text
                                style={
                                  styles.reviewReasonTitle
                                }
                              >
                                Missing details
                              </Text>

                              {reviewReasons.map(
                                (reason) => (
                                  <View
                                    key={reason}
                                    style={
                                      styles.reviewReasonRow
                                    }
                                  >
                                    <Text
                                      style={
                                        styles.reviewReasonBullet
                                      }
                                    >
                                      •
                                    </Text>

                                    <Text
                                      style={
                                        styles.reviewReasonText
                                      }
                                    >
                                      {reason}
                                    </Text>
                                  </View>
                                )
                              )}
                            </View>
                          )}

                        <ResultField
                          label="Location"
                          value={result.location}
                        />

                        <ResultField
                          label="Vendor"
                          value={result.vendor}
                        />

                        <ResultField
                          label="Manufacturer"
                          value={
                            result.manufacturer
                          }
                        />

                        <ResultField
                          label="Manufacturer part number"
                          value={
                            displayedPartNumber
                          }
                        />

                        <ResultField
                          label="Vendor part number"
                          value={
                            result.vendor_part_number
                          }
                        />

                        <ResultField
                          label="Description"
                          value={
                            result.description
                          }
                        />

                        <ResultField
                          label="Size or specification"
                          value={
                            result.size_specification
                          }
                        />

                        <ResultField
                          label="Package quantity"
                          value={
                            result.package_quantity
                          }
                        />



                        </InventoryItemSummary>

                        <View
                          style={
                            styles.resultActionsRow
                          }
                        >
                          <Pressable accessibilityRole="button"
                            onPress={() =>
                              viewSourcePhoto(
                                result
                              )
                            }
                            style={({
                              pressed,
                            }) => [
                              styles.photoButton,
                              pressed &&
                                styles.buttonPressed,
                            ]}
                          >
                            <Text
                              style={
                                styles.photoButtonText
                              }
                            >
                              Photo
                            </Text>
                          </Pressable>

                          <Pressable accessibilityRole="button"
                            onPress={() =>
                              beginEditing(index)
                            }
                            style={({
                              pressed,
                            }) => [
                              styles.editButton,
                              pressed &&
                                styles.buttonPressed,
                            ]}
                          >
                            <Text
                              style={
                                styles.editButtonText
                              }
                            >
                              Edit Item
                            </Text>
                          </Pressable>


                        </View>
                      </View>
                    );
                  }
                )}
                            </View>
                          )}
                        </View>
                      );
                    })
                  : reviewRows.slice(0, reviewLimit).map(
                  ({ result, index, part }) => {
                    if (part && part.photos.length > 1) return renderMultiPhotoPart(part, result);
                    const confidence =
                      getConfidencePercent(
                        result.confidence
                      );

                    const displayedPartNumber =
                      result.manufacturer_part_number ||
                      result.part_number;

                    const reviewReasons = getReviewReasons(result);
                    if (duplicateRows.has(index)) reviewReasons.push("Possible repeated part in this area. Compare labels before removing a duplicate. Package size is not a stock count.");

                    return (
                      <View
                        key={`${result.photo}-${index}`}
                        onLayout={(event) => {
                          resultCardPositions.current[index] =
                            event.nativeEvent.layout.y +
                            reviewSectionY.current;
                        }}
                        style={[
                          styles.resultCard,
                          getReviewReasons(result).length > 0 && styles.resultCardNeedsReview,
                          false && styles.resultCardConfirmed,
                        ]}
                      >
                        <InventoryItemSummary
                          fastenalMatch={part ? part.fastenal_match : result.fastenal_match}
                          title={result.description || 'Inventory item'}
                          identifier={displayedPartNumber || result.vendor_part_number || result.customer_part_number || result.fastenal_part_number || result.scanned_barcodes?.[0]?.value || ''}
                          identifierLabel={displayedPartNumber || result.vendor_part_number || result.customer_part_number || result.fastenal_part_number ? 'Part number' : 'Scanned code'}
                          photoUri={resolveReviewPhoto(result, recoveryRef.current?.photos || photos)?.uri}
                          scans={result.scanned_barcodes}
                          quantity={result.scanned_barcodes?.length === 1 ? result.scanned_barcodes[0].quantity : undefined}
                          location={result.location}
                          status={reviewReasons.length ? 'Missing details' : correctedWorkbookUrl ? 'Saved' : 'Saving'}
                          onPhoto={() => viewSourcePhoto(result)}
                        >
                        {reviewReasons.length > 0 && (
                            <View
                              style={
                                styles.reviewReasonCard
                              }
                            >
                              <Text
                                style={
                                  styles.reviewReasonTitle
                                }
                              >
                                Missing details
                              </Text>

                              {reviewReasons.map(
                                (reason) => (
                                  <View
                                    key={reason}
                                    style={
                                      styles.reviewReasonRow
                                    }
                                  >
                                    <Text
                                      style={
                                        styles.reviewReasonBullet
                                      }
                                    >
                                      •
                                    </Text>

                                    <Text
                                      style={
                                        styles.reviewReasonText
                                      }
                                    >
                                      {reason}
                                    </Text>
                                  </View>
                                )
                              )}
                            </View>
                          )}

                        <ResultField
                          label="Location"
                          value={result.location}
                        />

                        <ResultField
                          label="Vendor"
                          value={result.vendor}
                        />

                        <ResultField
                          label="Manufacturer"
                          value={
                            result.manufacturer
                          }
                        />

                        <ResultField
                          label="Manufacturer part number"
                          value={
                            displayedPartNumber
                          }
                        />

                        <ResultField
                          label="Vendor part number"
                          value={
                            result.vendor_part_number
                          }
                        />

                        <ResultField
                          label="Description"
                          value={
                            result.description
                          }
                        />

                        <ResultField
                          label="Size or specification"
                          value={
                            result.size_specification
                          }
                        />

                        <ResultField
                          label="Package quantity"
                          value={
                            result.package_quantity
                          }
                        />



                        </InventoryItemSummary>

                        <View
                          style={
                            styles.resultActionsRow
                          }
                        >
                          <Pressable accessibilityRole="button"
                            onPress={() =>
                              viewSourcePhoto(
                                result
                              )
                            }
                            style={({
                              pressed,
                            }) => [
                              styles.photoButton,
                              pressed &&
                                styles.buttonPressed,
                            ]}
                          >
                            <Text
                              style={
                                styles.photoButtonText
                              }
                            >
                              Photo
                            </Text>
                          </Pressable>

                          <Pressable accessibilityRole="button"
                            onPress={() =>
                              beginEditing(index)
                            }
                            style={({
                              pressed,
                            }) => [
                              styles.editButton,
                              pressed &&
                                styles.buttonPressed,
                            ]}
                          >
                            <Text
                              style={
                                styles.editButtonText
                              }
                            >
                              Edit Item
                            </Text>
                          </Pressable>


                        </View>
                      </View>
                    );
                  }
                )}
                {reviewRows.length > reviewLimit && <Pressable accessibilityRole="button" onPress={() => setReviewLimit(value => value + 40)} style={{padding:16}}>
                  <Text style={{color:palette.link}}>Show more items ({reviewLimit} of {reviewRows.length})</Text>
                </Pressable>}
              </View>
            )}
        </ScrollView>

        {!isProcessing && <View
          onLayout={(event) => {
            setFooterHeight(
              Math.ceil(event.nativeEvent.layout.height)
            );
          }}
          style={[
            styles.footer,
            {
              paddingBottom: Math.max(
                safeAreaInsets.bottom,
                10
              ),
            },
          ]}
        >
          {!hasResults ? (
            <>
            {nativeUploadSupported && photoCount > 0 && !isProcessing && <Pressable accessibilityRole="button" disabled={alertBusy} onPress={() => void toggleCompletionAlert()} style={{ padding: 14 }}>
              <Text style={{ color: palette.link, textAlign: "center" }}>{alertBusy ? "Updating notification…" : completionAlertToken ? "Completion notification on · Turn off" : "Notify me when analysis finishes"}</Text>
            </Pressable>}
            <Pressable accessibilityRole="button"
              disabled={
                isProcessing ||
                isFinalizing ||
                (photoCount === 0 && capturedScans.length === 0)
              }
              onPress={analyzePhotos}
              style={({ pressed }) => [
                styles.primaryButton,
                (isProcessing ||
                  isFinalizing ||
                  (photoCount === 0 && capturedScans.length === 0)) &&
                  styles.primaryButtonDisabled,
                pressed &&
                  !isProcessing &&
                  !isFinalizing &&
                  (photoCount > 0 || capturedScans.length > 0) &&
                  styles.buttonPressed,
              ]}
            >
              {isProcessing ? (
                <View
                  style={styles.processingRow}
                >
                  <ActivityIndicator
                    size="small"
                    color={palette.paper}
                  />

                  <Text
                    style={
                      styles.primaryButtonText
                    }
                  >
                    {jobProgress > 0
                      ? `Analyzing ${jobProgress}%`
                      : "Uploading Photos..."}
                  </Text>
                </View>
              ) : (
                <Text
                  style={
                    styles.primaryButtonText
                  }
                >
                  {photoCount === 0 && capturedScans.length > 0 ? `Save ${capturedScans.length} scanned items` : photoCount === 0
                    ? "Return and Add Photos"
                    : waitingForConnection ? "Waiting for connection…" : connection.connection === "offline" ? "Save and upload when connected" : `Analyze ${photoCount} ${
                        photoCount === 1
                          ? "Photo"
                          : "Photos"
                      }`}
                </Text>
              )}
            </Pressable>
            </>
          ) : (
            <>
              {Boolean(teamSessionId) && errorMessage.includes('another device') && <Pressable accessibilityRole="button" onPress={() => Alert.alert('Reload saved contribution?', 'This replaces unsaved edits on this device with the latest saved version. Your source photos remain available.', [{text:'Cancel',style:'cancel'},{text:'Reload saved version',onPress:()=>void reloadTeamContribution()}])} style={styles.primaryButton}><Text style={styles.primaryButtonText}>Reload saved contribution</Text></Pressable>}
              {!correctedWorkbookUrl && <Pressable accessibilityRole="button" disabled={isFinalizing || isProcessing} onPress={() => void finalizeWalkthrough(false)} style={styles.primaryButton}><Text style={styles.primaryButtonText}>{isFinalizing ? 'Saving inventory…' : 'Save inventory'}</Text></Pressable>}
              {Boolean(correctedWorkbookUrl) && Boolean(teamSessionId) && <Pressable accessibilityRole="button" disabled={isFinalizing} style={styles.primaryButton} onPress={() => router.replace({ pathname: '/shared', params: { visitId: teamSessionId } })}><Text style={styles.primaryButtonText}>Contribution saved · Open shared walkthrough</Text></Pressable>}
              {correctedWorkbookUrl && savedLayout && <Pressable accessibilityRole="button"
                style={styles.secondaryButton} onPress={()=>router.push({pathname:'/walkthrough-detail',params:{walkthroughId:String(savedLayout.id),section:'cross-references'}})}>
                <Text style={styles.secondaryButtonText}>View Fastenal cross-references</Text>
              </Pressable>}
              {correctedWorkbookUrl && !teamSessionId && (
                <CompletedWalkthroughActions remainingCount={remainingCount} recipientEmail={recipientEmail}
                  busy={isFinalizing} onView={openCorrectedWorkbook}
                  onEmail={() => { void finalizeWalkthrough(true); }} onDone={startOver} />
              )}
            </>
          )}

          {!hasResults && (
            <Text style={styles.footerNote}>
              Results save automatically. You can edit details after analysis.
            </Text>
          )}
        </View>}

        <Modal
          visible={sourcePhotoViewer !== null}
          animationType="fade"
          presentationStyle="pageSheet"
          allowSwipeDismissal
          onDismiss={() =>
            setSourcePhotoViewer(null)
          }
          onRequestClose={() =>
            setSourcePhotoViewer(null)
          }
        >
          <View style={styles.photoViewerSafeArea}>
            <View
              style={[
                styles.photoViewerHeader,
                {
                  minHeight:
                    68 + safeAreaInsets.top,
                  paddingTop:
                    safeAreaInsets.top,
                },
              ]}
            >
              <Pressable accessibilityRole="button"
                onPress={() =>
                  setSourcePhotoViewer(null)
                }
                hitSlop={12}
                style={({ pressed }) => [
                  styles.photoViewerCloseButton,
                  pressed &&
                    styles.buttonPressed,
                ]}
              >
                <Text
                  style={
                    styles.photoViewerCloseText
                  }
                >
                  Close
                </Text>
              </Pressable>

              <View style={styles.photoViewerTitleArea}>
                <Text
                  numberOfLines={1}
                  style={styles.photoViewerTitle}
                >
                  {partViewer?.title || sourcePhotoViewer?.label ||
                    "Source Photo"}
                </Text>
                <Text style={styles.photoViewerHint}>
                  Swipe photos · pinch to zoom
                </Text>
              </View>

              <View
                style={
                  styles.photoViewerHeaderSpacer
                }
              />
            </View>

            {sourcePhotoViewer && (
              <PhotoNavigation photos={partViewer?.photos ?? reviewPhotos(results, recoveryRef.current?.photos || photos)} current={sourcePhotoViewer} isZoomed={photoViewerIsZoomed} onSelect={photo => { lastPhotoViewerTapTime.current = 0; photoViewerIsZoomed.current = false; setSourcePhotoError(false); setSourcePhotoViewer(photo); }}>
<ScrollView key={sourcePhotoViewer.uri}
                ref={photoViewerScrollRef}
                style={styles.photoViewerScroll}
                contentContainerStyle={
                  styles.photoViewerContent
                }
                centerContent
                minimumZoomScale={1}
                maximumZoomScale={5}
                scrollEventThrottle={16}
                onScroll={(event) => {
                  const zoomScale =
                    event.nativeEvent.zoomScale;

                  if (
                    typeof zoomScale === "number"
                  ) {
                    photoViewerIsZoomed.current =
                      zoomScale > 1.1;
                  }
                }}
                showsHorizontalScrollIndicator={false}
                showsVerticalScrollIndicator={false}
              >
                <Pressable accessibilityRole="button"
                  onPress={handlePhotoViewerTap}
                  style={{
                    width: windowWidth,
                    height:
                      photoViewerImageHeight,
                  }}
                >
                  {sourcePhotoError && <Text style={{ color: '#FCA5A5', padding: 16 }}>This photo could not load. Check your connection and try again, or open its saved copy in customer History.</Text>}
                  <Image
                    onError={() => { if (sourcePhotoViewer.fallbackUri && sourcePhotoViewer.fallbackUri !== sourcePhotoViewer.uri) { const replacement = { ...sourcePhotoViewer, uri: sourcePhotoViewer.fallbackUri, fallbackUri: undefined };
                    setPartViewer(group => group && ({ ...group, photos: group.photos.map(photo => photo.uri === sourcePhotoViewer.uri ? replacement : photo) }));
                    setSourcePhotoViewer(replacement); } else setSourcePhotoError(true); }}
                    source={{
                      uri: sourcePhotoViewer.uri,
                    }}
                    resizeMode="contain"
                    style={styles.photoViewerImage}
                  />
                </Pressable>
              </ScrollView>
</PhotoNavigation>
            )}
          </View>
        </Modal>

        <Modal
          visible={
            editingIndex !== null &&
            editDraft !== null
          }
          animationType="slide"
          presentationStyle="pageSheet"
          onRequestClose={cancelEditing}
        >
          <SafeAreaView
            style={styles.modalSafeArea}
          >
            <KeyboardAvoidingView
              style={styles.modalScreen}
              behavior={
                Platform.OS === "ios"
                  ? "padding"
                  : undefined
              }
            >
              <View style={styles.modalHeader}>
                <Pressable accessibilityRole="button"
                  onPress={cancelEditing}
                  style={({ pressed }) => [
                    styles.modalCancelButton,
                    pressed &&
                      styles.buttonPressed,
                  ]}
                >
                  <Text
                    style={
                      styles.modalCancelButtonText
                    }
                  >
                    Cancel
                  </Text>
                </Pressable>

                <Text style={styles.modalTitle}>
                  Edit item
                </Text>

                <View
                  style={
                    styles.modalHeaderSpacer
                  }
                />
              </View>

              {editDraft && (
                <ScrollView
                  style={
                    styles.modalScrollView
                  }
                  contentContainerStyle={
                    styles.modalScrollContent
                  }
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={
                    false
                  }
                >
                  {(() => {
                    const index = getSourcePhotoIndex(editDraft.photo, photos.length);
                    const photo = index !== null && index >= 0 ? photos[index] : undefined;
                    return photo ? (LABEL_RETAKES_ENABLED ? <LabelSourcePhoto key={photo.uri} uri={photo.uri} box={editDraft.source_identifier_bbox || editDraft.source_bbox} /> : <View><Text style={{ color: palette.link, marginBottom: 8 }}>Source photo · pinch to zoom</Text><ScrollView style={{ height: 270 }} minimumZoomScale={1} maximumZoomScale={5} centerContent><Image source={{ uri: photo.uri }} style={{ width: "100%", height: 270 }} resizeMode="contain" /></ScrollView></View>) : <Text style={{ color: palette.warning }}>Source photo unavailable. Verify against the original label.</Text>;
                  })()}
                  <View
                    style={
                      styles.modalIntroCard
                    }
                  >
                    <Text
                      style={
                        styles.modalIntroTitle
                      }
                    >
                      Item{" "}
                      {editingIndex !== null
                        ? editingIndex + 1
                        : ""}
                    </Text>

                    <Text
                      style={
                        styles.modalIntroText
                      }
                    >
                      Compare the fields with the source photo and save any corrections.
                    </Text>
                  </View>

                  <EditableField
                    label="Location"
                    value={editDraft.location}
                    onChangeText={(value) =>
                      updateDraft(
                        "location",
                        value
                      )
                    }
                    placeholder="Example: Maintenance Area"
                  />

                  <EditableField
                    label="Vendor"
                    value={editDraft.vendor}
                    onChangeText={(value) =>
                      updateDraft(
                        "vendor",
                        value
                      )
                    }
                    placeholder="Example: Komar"
                  />

                  <EditableField
                    label="Manufacturer"
                    value={
                      editDraft.manufacturer
                    }
                    onChangeText={(value) =>
                      updateDraft(
                        "manufacturer",
                        value
                      )
                    }
                  />

                  <BarcodeSummary evidence={editDraft.barcode_evidence} />
                  {<BarcodeScanner key={`scanner-${editingIndex}`} existing={editDraft.scanned_barcodes || []}
                    nextOrder={nextScanOrder(results.flatMap((item, index) => (index === editingIndex ? editDraft : item).scanned_barcodes || []))}
                    otherScans={results.flatMap((item, index) => index === editingIndex ? [] : [...(item.scanned_barcodes || []), ...(item.barcode_evidence?.codes || []).map(code => ({ value: code.value, type: code.format.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^upca$/, 'upc_a').replace(/^upce$/, 'upc_e'), captured_at: '' }))])}
                    blocked={reviewTask !== null && reviewTask !== 'barcode'}
                    onBusy={busy => setReviewTask(busy ? 'barcode' : null)}
                    onAttach={async scan => {
                      const current = editDraftLatest.current;
                      if (!current) throw new Error('Open an inventory item before attaching a barcode.');
                      await persistReviewPatch(attachBarcode(current, scan));
                    }} />}
                  <ScannedBarcodes scans={editDraft.scanned_barcodes}
                    onNoteChange={!reviewTask ? (scan, notes) => setEditDraft(current => current && ({
                      ...current, scanned_barcodes: current.scanned_barcodes?.map(entry =>
                        scanKey(entry) === scanKey(scan) ? { ...entry, notes } : entry),
                    })) : undefined}
                    onRemove={!reviewTask ? scan => {
                    const current = editDraftLatest.current;
                    if (current) void persistReviewPatch(removeBarcode(current, scan)).catch(() => Alert.alert('Scan not saved', 'Keep this item open and retry saving the scan change.'));
                  } : undefined} />
                  <Text style={{ color: palette.warning, marginBottom: 12 }}>{getReviewReasons(editDraft).join(" · ") || ""}</Text>
                  {LABEL_RETAKES_ENABLED && !isScanReference(editDraft.photo) && <LabelRetakePanel key={editingIndex}
                    original={editDraft} attempt={editDraft.retake_attempt} customer={completedCustomer || selectedCustomerName}
                    customerId={customerId} location={editDraft.location}
                    blocked={reviewTask !== null && reviewTask !== "retake"}
                    onBusy={value => { retakeBusy.current = value; setReviewTask(value ? "retake" : null); }}
                    onAttempt={value => persistReviewPatch({ retake_attempt: value })}
                    onAttach={async index => {
                      const current = editDraftLatest.current;
                      if (!current?.retake_attempt?.jobId) return;
                      const reference = { job_id: current.retake_attempt.jobId, candidate_index: index };
                      const references = (current.retake_references || []).filter(ref => ref.job_id !== reference.job_id);
                      await persistReviewPatch({ retake_references: [...references, reference], is_confirmed: false, review_needed: true });
                    }}
                    onApply={(candidate, index) => setEditDraft(current => {
                      if (!current?.retake_attempt?.jobId) return current;
                      const reference = { job_id: current.retake_attempt.jobId, candidate_index: index };
                      const references = (current.retake_references || []).filter(ref => ref.job_id !== reference.job_id);
                      return { ...fillRetakeBlanks(current, candidate), retake_references: [...references, reference] };
                    })} />}
                  {SOURCING_ENABLED && !!currentJobId && <SourcingPanel initialManufacturer={editDraft.manufacturer} initialManufacturerPartNumber={editDraft.manufacturer_part_number} key={`sourcing-${editingIndex}`}
                    saved={editDraft.sourcing_state} jobId={currentJobId} photo={editDraft.photo}
                    existingFastenal={editDraft.fastenal_part_number} blocked={reviewTask !== null && reviewTask !== "sourcing"}
                    onBusy={value => setReviewTask(value ? "sourcing" : null)}
                    onState={value => persistReviewPatch({ sourcing_state: value, sourcing_lookup_id: value.proposalId, sourcing_lookup_token: value.targetToken })}
                    onClear={() => persistReviewPatch({ fastenal_part_number: editDraftLatest.current?.sourcing_selection_id ? (editDraftLatest.current?.sourcing_previous_fastenal || "") : (editDraftLatest.current?.fastenal_part_number || ""), sourcing_lookup_id: undefined, sourcing_lookup_token: undefined, sourcing_selection_id: undefined, sourcing_target_token: undefined, sourcing_previous_fastenal: undefined, sourcing_state: undefined, is_confirmed: false, review_needed: true })}
                    onSelected={async (state, proposal) => {
                      const current = editDraftLatest.current;
                      if (current) await persistReviewPatch(applySourcingSelection(current, state, proposal));
                    }} />}
                  <Text style={{ color: palette.ink, marginBottom: 12 }}>Source text: {editDraft.label_text || "No readable label text"}</Text>
                  <EditableField label="Observed part number (unclassified)" value={editDraft.part_number} onChangeText={value => updateDraft("part_number", value)} />
                  <EditableField label="Customer part number" value={editDraft.customer_part_number} onChangeText={value => updateDraft("customer_part_number", value)} />
                  <EditableField label="Fastenal item number" value={editDraft.fastenal_part_number} onChangeText={value => updateDraft("fastenal_part_number", value)} />
                  <EditableField
                    label="Manufacturer part number"
                    value={
                      editDraft.manufacturer_part_number
                    }
                    onChangeText={(value) =>
                      updateDraft(
                        "manufacturer_part_number",
                        value
                      )
                    }
                  />

                  <EditableField
                    label="Vendor part number"
                    value={
                      editDraft.vendor_part_number
                    }
                    onChangeText={(value) =>
                      updateDraft(
                        "vendor_part_number",
                        value
                      )
                    }
                  />

                  <EditableField
                    label="Description"
                    value={
                      editDraft.description
                    }
                    onChangeText={(value) =>
                      updateDraft(
                        "description",
                        value
                      )
                    }
                    multiline
                  />

                  <EditableField
                    label="Size or specification"
                    value={
                      editDraft.size_specification
                    }
                    onChangeText={(value) =>
                      updateDraft(
                        "size_specification",
                        value
                      )
                    }
                  />

                  <EditableField
                    label="Package quantity"
                    value={
                      editDraft.package_quantity
                    }
                    onChangeText={(value) =>
                      updateDraft(
                        "package_quantity",
                        value
                      )
                    }
                  />

                  <EditableField
                    label="Recognition notes"
                    value={editDraft.notes}
                    onChangeText={(value) =>
                      updateDraft(
                        "notes",
                        value
                      )
                    }
                    multiline
                  />

                  <EditableField
                    label="Visible label text"
                    value={
                      editDraft.label_text
                    }
                    onChangeText={(value) =>
                      updateDraft(
                        "label_text",
                        value
                      )
                    }
                    multiline
                  />

                  <Pressable accessibilityRole="button" onPress={() => saveEditedResult(true)} style={styles.saveChangesButton}>
                    <Text style={styles.saveChangesButtonText}>Save and next</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button"
                    onPress={() => saveEditedResult()}
                    style={({ pressed }) => [
                      styles.saveChangesButton,
                      pressed &&
                        styles.buttonPressed,
                    ]}
                  >
                    <Text
                      style={
                        styles.saveChangesButtonText
                      }
                    >
                      Save changes
                    </Text>
                  </Pressable>



                  <Pressable accessibilityRole="button"
                    onPress={
                      requestRemoveEditedResult
                    }
                    style={({ pressed }) => [
                      styles.removeResultButton,
                      pressed &&
                        styles.buttonPressed,
                    ]}
                  >
                    <Text
                      style={
                        styles.removeResultButtonText
                      }
                    >
                      Remove item
                    </Text>
                  </Pressable>
                </ScrollView>
              )}
            </KeyboardAvoidingView>
          </SafeAreaView>
        </Modal>
        </View>
      </KeyboardAvoidingView>
    </WorkspaceScreen>
  );
}

const styles = createPolishedStyles({
  safeArea: {
    flex: 1,
    backgroundColor: palette.canvas,
  },

  keyboardAvoidingView: {
    flex: 1,
  },

  screen: {
    flex: 1,
    backgroundColor: palette.canvas,
  },

  header: {
    minHeight: 56,
    alignItems: "flex-start",
    justifyContent: "center",
    paddingHorizontal: UI.screenPadding,
  },

  backButton: {
    width: 96,
    minHeight: UI.controlHeight,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: UI.cardRadius,
    backgroundColor: palette.tint,
  },

  backArrow: {
    color: palette.link,
    fontSize: 24,
    marginRight: 8,
  },

  backText: {
    color: palette.link,
    fontSize: 16,
    fontWeight: "800",
  },

  scrollView: {
    flex: 1,
  },

  scrollContent: {
    paddingHorizontal: UI.screenPadding,
    paddingTop: 12,
    paddingBottom: 32,
  },

  uploadCard: {
    minHeight: 200,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 24,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.paper,
    padding: 20,
  },

  uploadIconContainer: {
    width: 120,
    height: 92,
    alignItems: "center",
    justifyContent: "center",
  },

  uploadIcon: {
    fontSize: 48,
  },

  uploadArrow: {
    position: "absolute",
    color: palette.link,
    fontSize: 32,
    top: 31,
  },

  title: {flexShrink: 1,
    color: palette.ink,
    fontSize: UI.pageTitle,
    fontWeight: "800",
    textAlign: "center",
    marginTop: 18,
  },

  description: {
    color: palette.muted,
    fontSize: 17,
    lineHeight: 26,
    textAlign: "center",
    marginTop: 15,
  },

  nameSection: {
    marginTop: 24,
  },

  nameLabel: {
    color: palette.ink,
    fontSize: 16,
    fontWeight: "800",
    marginBottom: 10,
  },

  nameInput: {
    minHeight: 58,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: palette.field,
    backgroundColor: palette.paper,
    color: palette.ink,
    fontSize: 17,
    paddingHorizontal: 17,
  },

  nameInputDisabled: {
    opacity: 0.82,
  },

  selectedCustomerDetail: {
    color: palette.muted,
    fontSize: 14,
    marginTop: 9,
  },

  previewSection: {
    marginTop: 27,
  },

  previewHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 15,
  },

  previewHeaderText: {
    flex: 1,
  },

  previewTitle: {
    color: palette.ink,
    fontSize: 23,
    fontWeight: "800",
  },

  previewSubtitle: {
    color: palette.muted,
    fontSize: 14,
    marginTop: 4,
  },

  countBadge: {
    minWidth: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: palette.blue,
  },

  countBadgeText: {
    color: palette.paper,
    fontSize: 17,
    fontWeight: "800",
  },

  photoGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },

  photoCard: {
    width: "48%",
    aspectRatio: 1,
    overflow: "hidden",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: palette.line,
    marginRight: "2%",
    marginBottom: 12,
  },

  photoImage: {
    width: "100%",
    height: "100%",
  },

  photoOverlay: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    minHeight: 42,
    justifyContent: "center",
    paddingHorizontal: 12,
    backgroundColor: "rgba(5,15,26,0.84)",
  },

  photoNumber: {
    color: "#FFFFFF",
    fontWeight: "800",
  },

  processingCard: {
    minHeight: 200,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 24,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.paper,
    padding: 20,
  },

  processingTitle: {
    color: palette.ink,
    fontSize: UI.pageTitle,
    fontWeight: "800",
    textAlign: "center",
    marginTop: 12,
  },

  processingMessageHeading: {
    color: palette.link,
    fontSize: 13,
    fontWeight: "800",
    textAlign: "center",
    marginTop: 16,
  },

  processingText: {
    color: palette.muted,
    fontSize: 16,
    lineHeight: 24,
    textAlign: "center",
    marginTop: 6,
    minHeight: 48,
  },

  processingNote: {
    color: palette.link,
    fontSize: 15,
    fontWeight: "800",
    textAlign: "center",
    marginTop: 20,
  },

  processingProgressTrack: {
    width: "100%",
    height: 14,
    overflow: "hidden",
    borderRadius: 7,
    backgroundColor: palette.line,
    marginTop: 16,
  },

  processingProgressFill: {
    height: "100%",
    borderRadius: 7,
    backgroundColor: palette.blue,
  },

  processingProgressLabels: {
    width: "100%",
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 7,
  },

  processingProgressLabel: {
    color: palette.muted,
    fontSize: 12,
    fontWeight: "700",
  },

  processingKeepOpenText: {
    color: palette.muted,
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
    marginTop: 15,
  },

  errorCard: {
    flexDirection: "row",
    borderRadius: UI.cardRadius,
    borderWidth: 1,
    borderColor: palette.dangerLine,
    backgroundColor: palette.dangerBg,
    padding: UI.cardPadding,
  },

  errorIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    overflow: "hidden",
    color: palette.paper,
    backgroundColor: palette.danger,
    fontSize: 22,
    fontWeight: "900",
    textAlign: "center",
    lineHeight: 34,
    marginRight: 13,
  },

  errorTextContainer: {
    flex: 1,
  },

  errorTitle: {
    color: palette.ink,
    fontWeight: "800",
  },

  errorText: {
    color: palette.danger,
    lineHeight: 21,
    marginTop: 5,
  },

  resultsSection: {
    paddingBottom: 5,
  },

  readySummaryCard: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: UI.cardRadius,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.successBg,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },

  readySummaryCheck: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: palette.successBg,
    marginRight: 12,
  },

  readySummaryCheckText: {
    color: palette.success,
    fontSize: 20,
    fontWeight: "900",
  },

  readySummaryTextArea: {
    flex: 1,
  },

  readySummaryTitle: {
    color: palette.ink,
    fontSize: 18,
    fontWeight: "900",
  },

  readySummarySubtitle: {
    color: palette.success,
    fontSize: 13,
    marginTop: 3,
  },

  completedCard: {
    flexDirection: "row",
    gap: 12,
    alignItems: "center",
    borderRadius: UI.cardRadius,
    borderWidth: 1,
    borderColor: palette.successLine,
    backgroundColor: palette.successBg,
    paddingVertical: 12,
    paddingHorizontal: 12,
    marginBottom: 12,
  },

  completedIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: palette.successBg,
  },

  completedIconText: {
    color: palette.success,
    fontSize: 20,
    fontWeight: "900",
  },

  completedTitle: { color: palette.ink, fontSize: 16, fontWeight: "700" },
  completedText: { color: palette.muted, fontSize: 13, lineHeight: 18, marginTop: 4 },

  aiDisclaimerCard: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: UI.cardRadius,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.paper,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 16,
  },

  aiDisclaimerIcon: {
    width: 22,
    height: 22,
    borderRadius: 11,
    overflow: "hidden",
    color: palette.ink,
    backgroundColor: palette.paper,
    fontSize: 14,
    fontWeight: "800",
    textAlign: "center",
    lineHeight: 22,
    marginRight: 10,
  },

  aiDisclaimerText: {
    flex: 1,
    color: palette.muted,
    fontSize: 13,
    lineHeight: 18,
  },

  emailSuccessCard: {
    flexDirection: "row",
    borderRadius: UI.cardRadius,
    borderWidth: 1,
    borderColor: palette.successLine,
    backgroundColor: palette.paper,
    padding: UI.cardPadding,
    marginBottom: 18,
  },

  emailSuccessIcon: {
    color: palette.muted,
    fontSize: 30,
    marginRight: 14,
  },

  emailSuccessText: {
    flex: 1,
  },

  emailSuccessTitle: {
    color: palette.ink,
    fontSize: 17,
    fontWeight: "800",
  },

  emailSuccessDescription: {
    color: palette.success,
    lineHeight: 21,
    marginTop: 5,
  },

  reviewProgressCard: {
    borderRadius: UI.cardRadius,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.paper,
    padding: UI.cardPadding,
    marginBottom: 22,
  },

  reviewProgressHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  reviewProgressTitle: {
    color: palette.ink,
    fontSize: 18,
    fontWeight: "800",
  },

  reviewProgressText: {
    color: palette.muted,
    marginTop: 4,
  },

  progressBadge: {
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 8,
    backgroundColor: palette.warningBg,
  },

  progressBadgeComplete: {
    backgroundColor: palette.successBg,
  },

  progressBadgeText: {
    color: palette.warning,
    fontWeight: "900",
  },

  progressBadgeTextComplete: {
    color: palette.success,
  },

  progressTrack: {
    height: 10,
    overflow: "hidden",
    borderRadius: 5,
    backgroundColor: palette.line,
    marginTop: 16,
  },

  progressFill: {
    height: "100%",
    borderRadius: 5,
    backgroundColor: palette.success,
  },

  reviewQuickActions: {
    marginTop: 15,
  },

  jumpButton: {
    minHeight: 45,
    borderRadius: UI.cardRadius,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.tint,
  },

  jumpButtonText: {
    color: palette.link,
    fontWeight: "800",
  },

  confirmAllButton: {
    minHeight: 45,
    borderRadius: UI.cardRadius,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: palette.successBg,
    marginTop: 10,
  },

  confirmAllButtonText: {
    color: palette.success,
    fontWeight: "800",
  },

  resultsSubtitle: {
    color: palette.muted,
    fontSize: 13,
    marginTop: 3,
  },

  reviewModeToggle: {
    flexDirection: "row",
    borderRadius: 12,
    padding: 3,
    backgroundColor: palette.subtle,
    borderWidth: 1,
    borderColor: palette.line,
  },

  reviewModeOption: {
    minHeight: 44,
    paddingHorizontal: 13,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },

  reviewModeOptionActive: {
    backgroundColor: palette.blue,
  },

  reviewModeText: {
    color: palette.muted,
    fontSize: 12,
    fontWeight: "800",
  },

  reviewModeTextActive: {
    color: palette.paper,
  },

  areaReviewSection: {
    marginBottom: 18,
  },

  areaReviewHeader: {
    minHeight: 68,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.tint,
    paddingHorizontal: 15,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },

  areaReviewTitleRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
  },

  areaIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: palette.tint,
    marginRight: 11,
  },

  areaIconText: {
    color: palette.link,
    fontSize: 20,
    fontWeight: "800",
  },

  areaReviewTitleContainer: {
    flex: 1,
  },

  areaReviewTitle: {
    color: palette.ink,
    fontSize: 18,
    fontWeight: "800",
  },

  areaReviewMeta: {
    color: palette.muted,
    fontSize: 12,
    marginTop: 3,
  },

  areaChevron: {
    color: palette.link,
    fontSize: 24,
    fontWeight: "500",
    marginLeft: 12,
  },

  areaReviewItems: {
    paddingLeft: 4,
  },

  resultsHeader: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },

  resultsTitle: {
    color: palette.ink,
    fontSize: 25,
    fontWeight: "800",
  },

  resultCountBadge: {
    minWidth: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: palette.blue,
  },

  resultCountText: {
    color: palette.paper,
    fontWeight: "800",
  },

  resultCard: {
    borderRadius: UI.cardRadius,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.paper,
    padding: UI.cardPadding,
    marginBottom: 16,
  },

  resultCardNeedsReview: {
    borderColor: palette.warningLine,
    backgroundColor: palette.paper,
  },

  resultCardConfirmed: {
    borderColor: palette.line,
  },

  resultCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: palette.line,
  },

  resultNumber: {
    width: 43,
    height: 43,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: palette.blue,
    marginRight: 12,
  },

  resultNumberText: {
    color: palette.paper,
    fontWeight: "800",
  },

  resultHeaderTextContainer: {
    flex: 1,
    marginRight: 10,
  },

  resultCardTitle: {
    color: palette.ink,
    fontSize: 18,
    fontWeight: "800",
  },

  resultPhotoName: {
    color: palette.muted,
    fontSize: 12,
    marginTop: 4,
  },

  badgeColumn: {
    alignItems: "flex-end",
  },

  editedBadge: {
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
    backgroundColor: palette.tint,
    marginBottom: 5,
  },

  editedBadgeText: {
    color: palette.link,
    fontSize: 12,
    fontWeight: "900",
  },

  reviewBadge: {
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },

  reviewBadgeNeeded: {
    backgroundColor: palette.warningBg,
  },

  reviewBadgeReady: {
    backgroundColor: palette.successBg,
  },

  reviewBadgeText: {
    fontSize: 12,
    fontWeight: "900",
  },

  reviewBadgeTextNeeded: {
    color: palette.warning,
  },

  reviewBadgeTextReady: {
    color: palette.success,
  },

  reviewReasonCard: {
    borderRadius: UI.cardRadius,
    borderWidth: 1,
    borderColor: palette.warningLine,
    backgroundColor: palette.warningBg,
    padding: UI.cardPadding,
    marginTop: 16,
    marginBottom: 4,
  },

  reviewReasonTitle: {
    color: palette.warning,
    fontSize: 14,
    fontWeight: "900",
    marginBottom: 8,
  },

  reviewReasonRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginTop: 4,
  },

  reviewReasonBullet: {
    color: palette.warning,
    fontSize: 18,
    lineHeight: 20,
    marginRight: 8,
  },

  reviewReasonText: {
    flex: 1,
    color: palette.warning,
    fontSize: 14,
    lineHeight: 20,
  },

  resultField: {
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: palette.field,
  },

  resultFieldLabel: {
    color: palette.muted,
    fontSize: 12,
    fontWeight: "800",
    textTransform: "uppercase",
  },

  resultFieldValue: {
    color: palette.ink,
    fontSize: 16,
    lineHeight: 23,
    fontWeight: "600",
    marginTop: 5,
  },

  missingValue: {
    color: palette.muted,
    fontStyle: "italic",
  },

  confidenceSection: {
    paddingVertical: 15,
  },

  confidenceHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
  },

  confidenceValue: {
    color: palette.link,
    fontWeight: "800",
  },

  confidenceTrack: {
    height: 9,
    borderRadius: 5,
    overflow: "hidden",
    backgroundColor: palette.line,
    marginTop: 10,
  },

  confidenceFill: {
    height: "100%",
    backgroundColor: palette.blue,
  },

  resultActionsRow: {
    flexDirection: "row",
    marginTop: 16,
  },

  photoButton: {
    flex: 0.8,
    minHeight: 46,
    borderRadius: UI.cardRadius,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.tint,
    marginRight: 8,
  },

  photoButtonText: {
    color: palette.link,
    fontSize: 12,
    fontWeight: "900",
  },

  editButton: {
    flex: 0.8,
    minHeight: 46,
    borderRadius: UI.cardRadius,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: palette.blue,
    marginRight: 8,
  },

  editButtonText: {
    color: palette.paper,
    fontSize: 12,
    fontWeight: "800",
  },

  confirmButton: {
    flex: 1.4,
    minHeight: 46,
    borderRadius: UI.cardRadius,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.successBg,
  },

  confirmButtonText: {
    color: palette.success,
    fontSize: 12,
    fontWeight: "800",
  },

  unconfirmButton: {minHeight: 44,
    borderColor: palette.line,
    backgroundColor: palette.warningBg,
  },

  unconfirmButtonText: {
    color: palette.warning,
  },

  compactReviewStatus: {
    marginBottom: 9,
  },

  compactReviewHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  compactReviewTitle: {
    color: palette.ink,
    fontSize: 12,
    fontWeight: "900",
  },

  compactReviewCount: {
    color: palette.muted,
    fontSize: 12,
    fontWeight: "700",
  },

  compactProgressTrack: {
    height: 4,
    overflow: "hidden",
    borderRadius: 2,
    backgroundColor: palette.line,
    marginTop: 6,
  },

  compactProgressFill: {
    height: "100%",
    borderRadius: 2,
    backgroundColor: palette.success,
  },

  footer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 20,
    elevation: 20,
    paddingHorizontal: UI.screenPadding,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: palette.line,
    backgroundColor: palette.paper,
  },

  finalizeCard: {
    borderRadius: UI.cardRadius,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.paper,
    padding: 12,
  },

  finalizeHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },

  finalizeTitleArea: {
    flex: 1,
    paddingRight: 10,
  },

  finalizeTitle: {
    color: palette.ink,
    fontSize: 15,
    fontWeight: "900",
  },

  finalizeSubtitle: {
    color: palette.muted,
    fontSize: 12,
    marginTop: 2,
  },

  readyBadge: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.successBg,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },

  readyBadgeText: {
    color: palette.success,
    fontSize: 12,
    fontWeight: "900",
  },

  viewReportButton: {
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    backgroundColor: palette.success,
    marginBottom: 14,
  },

  viewReportButtonText: {
    color: palette.paper,
    fontSize: 14,
    fontWeight: "900",
  },

  reportChoiceDivider: {
    flexDirection: "row",
    alignItems: "center",
    marginVertical: 10,
  },

  reportChoiceLine: {
    flex: 1,
    height: 1,
    backgroundColor: palette.line,
  },

  reportChoiceText: {
    color: palette.muted,
    fontSize: 12,
    fontWeight: "900",
    marginHorizontal: 9,
  },

  compactEmailRow: {
    flexDirection: "row",
    alignItems: "center",
  },

  compactEmailInput: {
    flex: 1,
    minHeight: 44,
    justifyContent: "center",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: palette.field,
    backgroundColor: palette.paper,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginRight: 9,
  },

  reportRecipientLabel: {
    color: palette.muted,
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 0.6,
  },

  reportRecipientEmail: {
    color: palette.ink,
    fontSize: 12,
    fontWeight: "800",
    marginTop: 2,
  },

  compactFinalizeButton: {
    minWidth: 112,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    backgroundColor: palette.blue,
    paddingHorizontal: 16,
  },

  compactFinalizeButtonText: {
    color: palette.paper,
    fontSize: 14,
    fontWeight: "900",
  },

  completionActionsCard: {
    borderRadius: UI.cardRadius,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.successBg,
    padding: UI.cardPadding,
  },

  completionActionsHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 14,
  },

  completionCheck: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: palette.success,
    marginRight: 12,
  },

  completionCheckText: {
    color: palette.paper,
    fontSize: 22,
    fontWeight: "900",
  },

  completionActionsTitleArea: {
    flex: 1,
  },

  completionActionsTitle: {
    color: palette.ink,
    fontSize: 18,
    fontWeight: "900",
  },

  completionActionsSubtitle: {
    color: palette.success,
    fontSize: 12,
    marginTop: 3,
  },

  completionViewButton: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: UI.cardRadius,
    backgroundColor: palette.success,
  },

  completionViewButtonText: {
    color: palette.paper,
    fontSize: 15,
    fontWeight: "900",
  },

  completionEmailRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 10,
  },

  completionEmailInput: {
    flex: 1,
    minHeight: 46,
    justifyContent: "center",
    borderRadius: 13,
    borderWidth: 1,
    borderColor: palette.field,
    backgroundColor: palette.paper,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginRight: 9,
  },

  completionEmailButton: {
    minWidth: 112,
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: UI.cardRadius,
    backgroundColor: palette.blue,
    paddingHorizontal: 14,
  },

  completionEmailButtonText: {
    color: palette.paper,
    fontSize: 13,
    fontWeight: "900",
  },

  completionDoneButton: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: UI.cardRadius,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.successBg,
    marginTop: 10,
  },

  completionDoneButtonText: {
    color: palette.success,
    fontSize: 15,
    fontWeight: "900",
  },

  primaryButton: {
    minHeight: UI.controlHeight,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: UI.cardRadius,
    backgroundColor: palette.blue,
  },

  primaryButtonDisabled: {
    backgroundColor: palette.muted,
  },

  primaryButtonText: {
    color: palette.paper,
    fontSize: 16,
    fontWeight: "800",
  },

  discardButton: {
    alignSelf: "center",
    minHeight: 40,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 6,
    paddingHorizontal: 18,
  },

  discardButtonText: {
    color: palette.danger,
    fontSize: 13,
    fontWeight: "800",
    textAlign: "center",
    textDecorationLine: "underline",
  },

  correctedButton: {
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: UI.cardRadius,
    backgroundColor: palette.successBg,
    marginTop: 11,
  },

  correctedButtonText: {
    color: palette.success,
    fontSize: 14,
    fontWeight: "800",
  },

  secondaryButton: {
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: UI.cardRadius,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.tint,
    marginTop: 11,
  },

  secondaryButtonText: {
    color: palette.muted,
    fontSize: 14,
    fontWeight: "800",
  },

  processingRow: {
    flexDirection: "row",
    alignItems: "center",
  },

  unconfirmedFooterActions: {
    flexDirection: "row",
    gap: 8,
  },
  finishWithReviewButton: {
    flex: 1,
    minHeight: UI.controlHeight,
    borderRadius: UI.cardRadius,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.tint,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  finishWithReviewButtonText: {
    color: palette.link,
    fontSize: 14,
    fontWeight: "900",
    textAlign: "center",
  },
  footerNote: {
    color: palette.muted,
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
    marginTop: 12,
  },

  disabledButton: {
    opacity: 0.55,
  },

  buttonPressed: {
    opacity: 0.76,
    transform: [{ scale: 0.99 }],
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

  modalSafeArea: {
    flex: 1,
    backgroundColor: palette.canvas,
  },

  modalScreen: {
    flex: 1,
  },

  modalHeader: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    borderBottomWidth: 1,
    borderBottomColor: palette.line,
  },

  modalCancelButton: {
    minWidth: 70,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    backgroundColor: palette.tint,
  },

  modalCancelButtonText: {
    color: palette.muted,
    fontWeight: "800",
  },

  modalTitle: {
    flex: 1,
    textAlign: "center",
    marginHorizontal: 8,
    color: palette.ink,
    fontSize: 18,
    fontWeight: "800",
  },

  modalHeaderSpacer: {
    width: 70,
  },

  modalScrollView: {
    flex: 1,
  },

  modalScrollContent: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 44,
  },

  modalIntroCard: {
    borderRadius: UI.cardRadius,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.paper,
    padding: UI.cardPadding,
    marginBottom: 20,
  },

  modalIntroTitle: {
    color: palette.ink,
    fontSize: 21,
    fontWeight: "800",
  },

  modalIntroText: {
    color: palette.muted,
    lineHeight: 21,
    marginTop: 7,
  },

  editField: {
    marginBottom: 17,
  },

  editFieldLabel: {
    color: palette.muted,
    fontSize: 13,
    fontWeight: "800",
    textTransform: "uppercase",
    marginBottom: 8,
  },

  editInput: {
    minHeight: 55,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: palette.field,
    backgroundColor: palette.paper,
    color: palette.ink,
    fontSize: 16,
    paddingHorizontal: 15,
  },

  editInputMultiline: {
    minHeight: 110,
    paddingTop: 14,
    paddingBottom: 14,
  },

  saveChangesButton: {
    minHeight: UI.controlHeight,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: UI.cardRadius,
    backgroundColor: palette.blue,
    marginTop: 6,
  },

  saveChangesButtonText: {
    color: palette.paper,
    fontSize: 16,
    fontWeight: "800",
  },

  removeResultButton: {
    minHeight: UI.controlHeight,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: UI.cardRadius,
    borderWidth: 1,
    borderColor: palette.dangerLine,
    backgroundColor: palette.dangerBg,
    marginTop: 12,
  },

  removeResultButtonText: {
    color: palette.danger,
    fontSize: 15,
    fontWeight: "900",
  },
});
