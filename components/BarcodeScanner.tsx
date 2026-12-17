import {
  CameraView,
  useCameraPermissions,
  type BarcodeScanningResult,
} from "expo-camera";
import { useEffect, useRef, useState } from "react";
import * as Haptics from "expo-haptics";
import {
  AppState,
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
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { palette } from "../constants/workspace";
import {
  SCAN_TYPES,
  SCAN_NOTE_LIMIT,
  displayBarcode,
  scannedBarcode,
  scanKey,
  type BarcodeScan,
} from "../lib/barcode-scans";

export type ScanLabelPhoto = { uri: string; width: number; height: number };
type Props = {
  existing: BarcodeScan[];
  nextOrder?: number;
  otherScans: BarcodeScan[];
  blocked: boolean;
  onAttach: (scan: BarcodeScan, photo?: ScanLabelPhoto) => Promise<void>;
  onBusy: (value: boolean) => void;
  title?: string;
  attachLabel?: string;
  contextText?: string;
  continuous?: boolean;
  allowLabelPhoto?: boolean;
};
const modes = ["Auto", "Barcode", "QR code"] as const;
type ScanMode = (typeof modes)[number];
const settings = {
  Auto: { barcodeTypes: [...SCAN_TYPES] },
  Barcode: { barcodeTypes: SCAN_TYPES.filter((type) => type !== "qr") },
  "QR code": { barcodeTypes: SCAN_TYPES.filter((type) => type === "qr") },
};
const format: Record<string, string> = {
  ean13: "EAN-13",
  ean8: "EAN-8",
  upc_a: "UPC-A",
  upc_e: "UPC-E",
  code128: "Code 128",
  code39: "Code 39",
  code93: "Code 93",
  datamatrix: "Data Matrix",
  qr: "QR code",
  itf14: "ITF-14",
  codabar: "Codabar",
};
const sameCode = (a: BarcodeScan, b: BarcodeScan) =>
  a.value === b.value || scanKey(a) === scanKey(b);
const feedback = (warning: boolean) => {
  void Haptics.notificationAsync(
    warning
      ? Haptics.NotificationFeedbackType.Warning
      : Haptics.NotificationFeedbackType.Success,
  ).catch(() => {});
};

export function BarcodeScanner({
  continuous = false,
  allowLabelPhoto = false,
  existing,
  nextOrder,
  otherScans,
  blocked,
  onAttach,
  onBusy,
  title = "Scan for this item",
  attachLabel = "Attach code to this item",
  contextText = "Scanned codes stay separate from part numbers.",
}: Props) {
  const camera = useRef<CameraView | null>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const { height, width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<ScanMode>("Auto");
  const [open, setOpen] = useState(false);
  const [lifecycle, setLifecycle] = useState({
    foreground: AppState.currentState === "active",
  });
  const { foreground } = lifecycle;
  const [scan, setScan] = useState<BarcodeScan | null>(null);
  const [count, setCount] = useState("1");
  const [editingNotes, setEditingNotes] = useState(false);
  const [notes, setNotes] = useState("");
  const [photo, setPhoto] = useState<ScanLabelPhoto | undefined>();
  const [photographing, setPhotographing] = useState(false);
  const [torch, setTorch] = useState(false);
  const [cameraError, setCameraError] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [taking, setTaking] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [quick, setQuick] = useState(false);
  const [last, setLast] = useState<BarcodeScan | null>(null);
  const [savedCount, setSavedCount] = useState(0);
  const [skipped, setSkipped] = useState("");
  // Synchronous locks cover repeated camera events and double taps before React renders.
  const active = useRef(false),
    pending = useRef(false),
    writing = useRef(false),
    shooting = useRef(false);
  const generation = useRef(0),
    visible = useRef(AppState.currentState === "active");
  const savedHere = useRef<Set<string>>(new Set());
  const busy = useRef(onBusy);
  busy.current = onBusy;
  const scroll = useRef<ScrollView | null>(null);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      visible.current = state === "active";
      if (!visible.current) generation.current++;
      // A batched pause/resume must still refresh the camera callback epoch.
      setLifecycle({ foreground: visible.current });
    });
    return () => {
      sub.remove();
      generation.current++;
      if (active.current) busy.current(false);
      active.current = false;
    };
  }, []);
  const quantity = Number(count);
  const valid = /^[0-9]{1,4}$/.test(count) && quantity >= 1 && quantity <= 9999;
  const already = !!scan && existing.some((s) => sameCode(s, scan));
  const elsewhere = !!scan && otherScans.some((s) => sameCode(s, scan));
  const working = saving || taking;
  const showCamera = !scan || photographing;
  const cameraHeight = Math.max(
    140,
    Math.min(
      430,
      Math.round(
        height * (last && !photographing && height < 660 ? 0.29 : 0.4),
      ),
      Math.round(width * 0.88),
    ),
  );
  const epoch = generation.current;

  type Bounds = { y: number; height: number };
  const quantityFocused = useRef(false);
  const layout = useRef<{
    viewport: number;
    cardY: number;
    quantity?: Bounds;
  }>({ viewport: 0, cardY: 0 });

  // The fixed actions reduce the visible scroll area independently of the keyboard.
  function revealQuantity() {
    if (!quantityFocused.current) return;
    const { viewport, cardY } = layout.current;
    const field = layout.current.quantity;
    if (!field || !viewport) return;
    const margin = Math.max(0, (viewport - field.height) / 2);
    scroll.current?.scrollTo({
      y: Math.max(0, cardY + field.y - margin),
      animated: false,
    });
  }
  function top() {
    quantityFocused.current = false;
    scroll.current?.scrollTo({ y: 0, animated: false });
  }
  function clearPending() {
    generation.current++;
    pending.current = false;
    setScan(null);
    setCount("1");
    setEditingNotes(false);
    setNotes("");
    setPhoto(undefined);
    setPhotographing(false);
    setDiscard(false);
    setError("");
    setSkipped("");
    setCameraError(false);
    top();
  }
  function start() {
    if (active.current || blocked) return;
    active.current = true;
    clearPending();
    savedHere.current.clear();
    setMode("Auto");
    setLast(null);
    setSavedCount(0);
    setQuick(false);
    setTorch(false);
    setOpen(true);
    onBusy(true);
  }
  function selectMode(next: ScanMode) {
    if (next === mode || pending.current || writing.current) return;
    generation.current++;
    setMode(next);
    setSkipped("");
    setError("");
  }
  function close() {
    if (writing.current || shooting.current || !active.current) return;
    active.current = false;
    clearPending();
    setOpen(false);
    setTorch(false);
    onBusy(false);
  }
  function requestClose() {
    if (editingNotes) {
      setEditingNotes(false);
      return;
    }
    if (writing.current || shooting.current) return;
    if (discard) {
      setDiscard(false);
      return;
    }
    if (photographing) {
      setPhotographing(false);
      setCameraError(false);
      setError("");
      top();
      return;
    }
    if (pending.current && !already) {
      setDiscard(true);
      top();
      return;
    }
    close();
  }
  async function save(value: BarcodeScan, qty: number, label?: ScanLabelPhoto) {
    if (
      !active.current ||
      writing.current ||
      shooting.current ||
      blocked ||
      !pending.current ||
      !Number.isInteger(qty) ||
      qty < 1 ||
      qty > 9999
    )
      return;
    if (
      existing.some((s) => sameCode(s, value)) ||
      savedHere.current.has(scanKey(value))
    )
      return;
    writing.current = true;
    setSaving(true);
    setError("");
    const record: BarcodeScan = {
      ...value, quantity: qty,
      ...(nextOrder ? { scan_order: nextOrder } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    };
    try {
      await onAttach(record, label);
      if (quick) feedback(false);
      savedHere.current.add(scanKey(record));
      setLast(record);
      setSavedCount((n) => n + 1);
      clearPending();
      if (!continuous) {
        active.current = false;
        setOpen(false);
        setTorch(false);
        onBusy(false);
      }
    } catch (issue) {
      // A failed automatic save becomes a normal review with the exact original code.
      setQuick(false);
      setScan(value);
      setCount(String(qty));
      setPhoto(label);
      setError(
        issue instanceof Error
          ? issue.message
          : "Could not save this code. Try again.",
      );
      top();
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }
  function read(result: BarcodeScanningResult) {
    if (
      !active.current ||
      epoch !== generation.current ||
      !(settings[mode].barcodeTypes as readonly string[]).includes(result.type) ||
      pending.current ||
      writing.current ||
      blocked ||
      !visible.current
    )
      return;
    let next: BarcodeScan;
    try {
      next = scannedBarcode(result.data, result.type);
    } catch (issue) {
      setError(
        issue instanceof Error
          ? issue.message
          : "Unreadable code. Try a label photo.",
      );
      return;
    }
    const key = scanKey(next);
    const repeated =
      savedHere.current.has(key) || existing.some((s) => sameCode(s, next));
    if (continuous && repeated) {
      setError("");
      if (!last || !sameCode(last, next))
        setSkipped(displayBarcode(next.value));
      else setSkipped("");
      return;
    }
    const duplicate = otherScans.some((s) => sameCode(s, next));
    pending.current = true;
    setError("");
    setSkipped("");
    setCount("1");
    setPhoto(undefined);
    // Links and structured QR content always stop for review, even during auto-save.
    const reviewQR = next.type === "qr" && !/^[A-Za-z0-9*_-]+$/.test(next.value);
    if (continuous && quick && !duplicate && !repeated && !reviewQR) {
      void save(next, 1);
      return;
    }
    feedback(repeated || duplicate);
    if (duplicate || reviewQR) setQuick(false);
    setScan(next);
    top();
  }
  async function takePhoto() {
    if (shooting.current || writing.current || !visible.current) return;
    shooting.current = true;
    setTaking(true);
    setError("");
    try {
      const shot = await camera.current?.takePictureAsync({ quality: 1 });
      if (!shot?.uri) throw Error("Camera is not ready. Try again.");
      setPhoto({ uri: shot.uri, width: shot.width, height: shot.height });
      setPhotographing(false);
      top();
    } catch (issue) {
      setError(
        issue instanceof Error
          ? issue.message
          : "Could not take the photo. Try again.",
      );
    } finally {
      shooting.current = false;
      setTaking(false);
    }
  }
  function action(
    label: string,
    press: () => void,
    primary = false,
    disabled = false,
    accessibilityLabel = label,
  ) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={press}
        style={({ pressed }) => [
          s.button,
          primary ? s.primary : s.secondary,
          disabled && s.disabled,
          pressed && s.pressed,
        ]}
      >
        <Text
          style={[
            s.buttonText,
            { color: primary ? palette.paper : palette.link },
          ]}
        >
          {label}
        </Text>
      </Pressable>
    );
  }
  if (!open)
    return (
      <View style={{ marginVertical: 10 }}>
        {action(
          "Scan barcode or QR code",
          start,
          false,
          blocked,
          "Scan barcode or QR code. " + title,
        )}
      </View>
    );
  const settingsOnly =
    permission?.canAskAgain === false && Platform.OS !== "web";
  const ready = foreground && !!permission?.granted && !cameraError;
  return (
    <Modal
      visible
      presentationStyle="fullScreen"
      animationType="slide"
      onRequestClose={requestClose}
    >
      <View
        style={[s.safe, {
          paddingTop: insets.top, paddingBottom: insets.bottom,
          paddingLeft: insets.left, paddingRight: insets.right,
        }]}
      >
        <KeyboardAvoidingView
          style={s.fill}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          {editingNotes && scan ? (
            <View style={s.body}>
              <View style={s.header}>
                <View style={s.headerCopy}>
                  <Text style={s.headerTitle}>Scan notes</Text>
                  <Text numberOfLines={1} style={s.headerDetail}>
                    {displayBarcode(scan.value)}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Done"
                  onPress={requestClose}
                  style={s.close}
                >
                  <Text style={s.closeText}>Done</Text>
                </Pressable>
              </View>
              <TextInput
                autoFocus
                accessibilityLabel="Notes (optional)"
                value={notes}
                onChangeText={setNotes}
                placeholder="Bin, shelf or other details"
                placeholderTextColor={palette.muted}
                multiline
                scrollEnabled
                maxLength={SCAN_NOTE_LIMIT}
                style={s.noteEditor}
              />
            </View>
          ) : (
            <>
          <View style={s.header}>
            <View style={s.headerCopy}>
              <Text style={s.headerTitle}>Inventory scanner</Text>
              <Text numberOfLines={2} style={s.headerDetail}>
                {title}
                {continuous ? " · " + savedCount + " saved" : ""}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                photographing ? "Cancel photo" : "Close scanner"
              }
              disabled={working}
              onPress={requestClose}
              style={s.close}
            >
              <Text style={s.closeText}>
                {photographing ? "Cancel" : "Close"}
              </Text>
            </Pressable>
          </View>
          <View style={s.body}>
            <ScrollView
              ref={scroll}
              style={s.fill}
              contentContainerStyle={s.content}
              onLayout={({ nativeEvent }) => {
                layout.current.viewport = nativeEvent.layout.height;
                revealQuantity();
              }}
              keyboardShouldPersistTaps="handled"
            >
              {!!error && !discard && (
                <Text
                  accessibilityRole="alert"
                  accessibilityLiveRegion="assertive"
                  style={s.error}
                >
                  {error}
                </Text>
              )}
              {discard ? (
                <View style={s.card}>
                  <Text style={s.heading}>Discard this unsaved scan?</Text>
                  <Text selectable style={s.code}>
                    {scan && displayBarcode(scan.value)}
                  </Text>
                  <Text style={s.copy}>
                    Previously saved scans will stay in place.
                  </Text>
                  {action("Keep reviewing", () => setDiscard(false), true)}
                  {action("Discard and close", close)}
                </View>
              ) : showCamera ? (
                <>
                  {photographing || saving ? (
                    <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={s.heading}>
                      {photographing ? "Photograph the label" : "Saving scan…"}
                    </Text>
                  ) : (
                    <View style={s.modes}>
                      {modes.map((option) => (
                        <Pressable
                          key={option}
                          accessibilityRole="button"
                          accessibilityLabel={option === "Auto" ? "Detect both formats" : option + " only"}
                          accessibilityState={{ selected: mode === option }}
                          onPress={() => selectMode(option)}
                          style={[s.option, mode === option && s.activeOption]}
                        >
                          <Text style={[s.buttonText, { color: mode === option ? palette.paper : palette.link }]}>
                            {option}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  )}
                  {continuous && !photographing && last && (
                    <View style={s.receipt} accessibilityLiveRegion="polite">
                      <Text style={s.success}>
                        Last saved{last.scan_order ? ` #${last.scan_order}` : ""} · {format[last.type] || last.type} · Qty {last.quantity}
                      </Text>
                      <Text selectable style={s.savedCode}>
                        {displayBarcode(last.value)}
                      </Text>
                      {!!last.notes && <Text numberOfLines={2} style={s.copy}>{last.notes}</Text>}
                    </View>
                  )}
                  {!!skipped && (
                    <Text style={s.warning}>
                      Already saved here · {skipped}. Aim at a different code.
                    </Text>
                  )}
                  {!foreground ? (
                    <Text style={s.copy}>
                      Scanner paused while the app is in the background.
                    </Text>
                  ) : !permission?.granted ? (
                    <View style={s.card}>
                      <Text style={s.copy}>
                        Allow camera access to scan labels.
                        {Platform.OS === "web"
                          ? " If access was blocked, enable Camera in the site settings and retry."
                          : ""}
                      </Text>
                      {action(
                        settingsOnly ? "Open camera settings" : "Allow camera",
                        () => {
                          setError("");
                          void (
                            settingsOnly
                              ? Linking.openSettings()
                              : requestPermission()
                          ).catch(() =>
                            setError(
                              "Check camera access in settings and try again.",
                            ),
                          );
                        },
                        true,
                      )}
                    </View>
                  ) : cameraError ? (
                    action("Retry camera", () => {
                      generation.current++;
                      setCameraError(false);
                      setError("");
                    })
                  ) : (
                    <>
                      <View style={[s.preview, { height: cameraHeight }]}>
                        <CameraView
                          key={Platform.OS === "web" ? "web" : mode}
                          ref={camera}
                          facing="back"
                          enableTorch={torch}
                          barcodeScannerSettings={settings[mode]}
                          onBarcodeScanned={photographing ? undefined : read}
                          onMountError={(issue) => {
                            if (
                              active.current &&
                              generation.current === epoch
                            ) {
                              top();
                              setCameraError(true);
                              setError(
                                issue.message || "The camera could not start.",
                              );
                            }
                          }}
                          style={{ width: "100%", height: cameraHeight }}
                        />
                        {!photographing && (
                          <View
                            pointerEvents="none"
                            style={[
                              s.guide,
                              mode === "QR code"
                                ? { height: cameraHeight * 0.7, aspectRatio: 1, alignSelf: "center" }
                                : s.wideGuide,
                            ]}
                          >
                            <View style={s.guideInner} />
                          </View>
                        )}
                      </View>
                      <View style={s.row}>
                        <Text style={[s.copy, s.fill]}>
                          {photographing
                            ? "Fit the entire label in the photo."
                            : quick
                              ? "Auto-save is on. Aim at one code at a time."
                              : mode === "QR code"
                                ? "Center one QR code in the square."
                                : mode === "Barcode"
                                  ? "Center one barcode in the frame."
                                  : "Aim at one barcode or QR code."}
                        </Text>
                        {action(
                          torch ? "Light off" : "Light on",
                          () => setTorch((v) => !v),
                          false,
                          working,
                          torch
                            ? "Turn scanner light off"
                            : "Turn scanner light on",
                        )}
                      </View>
                    </>
                  )}
                  {!photographing && !quick && (
                    <Text style={s.copy}>{contextText}</Text>
                  )}
                </>
              ) : (
                scan && (
                  <>
                    <View style={s.card} accessibilityLiveRegion="polite">
                      <Text style={already ? s.warning : s.detected}>
                        {already
                          ? "Already attached"
                          : scan.type === "qr"
                            ? "QR code detected · Not saved yet"
                            : "Barcode detected · Not saved yet"}
                      </Text>
                      {!!nextOrder && !already && <Text style={s.copy}>Scan #{nextOrder}</Text>}
                      <Text selectable style={[s.code, scan.value.length > 18 && s.longCode]}>
                        {displayBarcode(scan.value)}
                      </Text>
                      <Text style={s.copy}>
                        {scan.type === "qr"
                          ? /^[a-z][a-z0-9+.-]*:/i.test(scan.value)
                            ? "This will save the text without opening the link."
                            : allowLabelPhoto && !photo && !already
                              ? "Add a label photo to capture the printed part number."
                              : "QR code · Scanning paused"
                          : (format[scan.type] || scan.type) + " · Scanning paused"}
                      </Text>
                      {already ? (
                        <Text style={s.warning}>
                          This code is already on this item. Scan a different
                          code.
                        </Text>
                      ) : elsewhere ? (
                        <Text style={s.warning}>
                          {continuous
                            ? "This code is also in another area. Confirm it belongs here."
                            : "This code is attached to another item. Check before attaching it here."}
                        </Text>
                      ) : null}
                    </View>
                    {!already && (
                      <View
                        style={s.card}
                        onLayout={({ nativeEvent }) => {
                          layout.current.cardY = nativeEvent.layout.y;
                          revealQuantity();
                        }}
                      >
                        <Text style={s.label}>Counted quantity</Text>
                        <View
                          style={s.row}
                          onLayout={({ nativeEvent }) => {
                            layout.current.quantity = nativeEvent.layout;
                            revealQuantity();
                          }}
                        >
                          {action(
                            "−",
                            () =>
                              setCount(
                                String(Math.max(1, (quantity || 1) - 1)),
                              ),
                            false,
                            working || quantity <= 1,
                            "Decrease counted quantity",
                          )}
                          <TextInput
                            accessibilityLabel="Counted quantity"
                            onFocus={() => { quantityFocused.current = true; revealQuantity(); }}
                            onBlur={() => { quantityFocused.current = false; }}
                            keyboardType="number-pad"
                            inputMode="numeric"
                            selectTextOnFocus
                            value={count}
                            editable={!working}
                            onChangeText={(v) => {
                              if (/^\d*$/.test(v)) setCount(v);
                            }}
                            style={s.quantity}
                          />
                          {action(
                            "+",
                            () =>
                              setCount(
                                String(Math.min(9999, (quantity || 0) + 1)),
                              ),
                            false,
                            working || quantity >= 9999,
                            "Increase counted quantity",
                          )}
                        </View>
                        {!valid && (
                          <Text style={s.warning}>
                            Enter a whole number from 1 to 9,999.
                          </Text>
                        )}
                        <Text style={s.label}>Notes (optional)</Text>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Notes (optional)"
                          accessibilityValue={{ text: notes || "Add a note" }}
                          disabled={working}
                          onPress={() => setEditingNotes(true)}
                          style={s.notePreview}
                        >
                          <Text numberOfLines={4} style={notes ? s.noteText : s.copy}>
                            {notes || "Bin, shelf or other details"}
                          </Text>
                        </Pressable>
                      </View>
                    )}
                    {allowLabelPhoto && !already && (
                      <View style={s.card}>
                        {photo && (
                          <Image
                            accessibilityLabel="Attached label photo preview"
                            source={{ uri: photo.uri }}
                            style={s.photo}
                            resizeMode="contain"
                          />
                        )}
                        {action(
                          photo
                            ? "Retake label photo"
                            : "Add label photo (optional)",
                          () => {
                            setError("");
                            setCameraError(false);
                            setPhotographing(true);
                            top();
                          },
                          false,
                          working,
                        )}
                        {photo &&
                          action(
                            "Remove label photo",
                            () => setPhoto(undefined),
                            false,
                            working,
                          )}
                      </View>
                    )}
                  </>
                )
              )}
            </ScrollView>
            {continuous && !scan && (
              <Pressable
                accessibilityRole="switch"
                accessibilityLabel="Auto-save single items"
                accessibilityState={{ checked: quick, disabled: working }}
                disabled={working}
                onPress={() => {
                  if (!pending.current && !writing.current) {
                    generation.current++;
                    setQuick((v) => !v);
                  }
                }}
                style={[
                  s.mode,
                  { width: "100%", maxWidth: 660, alignSelf: "center" },
                ]}
              >
                <View style={s.fill}>
                  <Text style={s.label}>Auto-save single items</Text>
                  <Text style={s.copy}>
                    {quick
                      ? "Qty 1, no photo. Add notes in Scan order after closing."
                      : "Save at qty 1. Add notes later in Scan order."}
                  </Text>
                </View>
                <View style={[s.switch, quick && s.switchOn]}>
                  <Text
                    style={[
                      s.buttonText,
                      { color: quick ? palette.paper : palette.ink },
                    ]}
                  >
                    {quick ? "On" : "Off"}
                  </Text>
                </View>
              </Pressable>
            )}
            {!discard && scan && (
              <View style={s.footer}>
                {photographing ? (
                  action(
                    taking ? "Taking photo…" : "Take label photo",
                    takePhoto,
                    true,
                    working || !ready,
                  )
                ) : (
                  <>
                    {!already &&
                      action(
                        saving
                          ? "Saving scan…"
                          : continuous
                            ? "Save & next"
                            : attachLabel,
                        () => save(scan, quantity, photo),
                        true,
                        working || blocked || !valid,
                      )}
                    {action(
                      "Scan again",
                      () => {
                        if (!writing.current && !shooting.current)
                          clearPending();
                      },
                      !!already,
                      working,
                    )}
                  </>
                )}
              </View>
            )}
          </View>
            </>
          )}
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0, minHeight: 0 },
  safe: { flex: 1, backgroundColor: palette.navy },
  header: {
    backgroundColor: palette.navy,
    paddingHorizontal: 16,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  headerCopy: { flex: 1, minWidth: 0 },
  headerTitle: { color: palette.paper, fontSize: 20, fontWeight: "800" },
  headerDetail: { color: "#D5E3F6", fontSize: 14, marginTop: 3 },
  close: {
    minHeight: 44,
    paddingHorizontal: 14,
    justifyContent: "center",
    borderRadius: 10,
    backgroundColor: "#213958",
  },
  closeText: { color: palette.paper, fontWeight: "700", fontSize: 16 },
  body: { flex: 1, minHeight: 0, backgroundColor: palette.canvas },
  content: {
    width: "100%",
    maxWidth: 660,
    alignSelf: "center",
    padding: 16,
    gap: 14,
    paddingBottom: 28,
  },
  heading: {
    color: palette.ink,
    fontSize: 23,
    fontWeight: "800",
    letterSpacing: -0.4,
  },
  copy: { color: palette.muted, fontSize: 15, lineHeight: 21 },
  preview: {
    backgroundColor: palette.navy,
    overflow: "hidden",
    borderRadius: 15,
    justifyContent: "center",
  },
  modes: {
    flexDirection: "row",
    padding: 4,
    borderRadius: 13,
    backgroundColor: palette.tint,
  },
  option: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  activeOption: { backgroundColor: palette.blue },
  wideGuide: {
    left: "7%",
    right: "7%",
    top: "30%",
    bottom: "30%",
  },
  guide: {
    position: "absolute",
    borderColor: "rgba(8,24,49,0.5)",
    borderWidth: 1,
    borderRadius: 11,
  },
  guideInner: { flex: 1, borderWidth: 2, borderColor: "#FFFFFF", borderRadius: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  card: {
    backgroundColor: palette.paper,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: palette.line,
    gap: 10,
  },
  label: { color: palette.ink, fontSize: 17, fontWeight: "700" },
  detected: { color: palette.link, fontWeight: "700", fontSize: 16 },
  code: {
    color: palette.ink,
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: 0.4,
    fontVariant: ["tabular-nums"],
  },
  longCode: { fontSize: 18, letterSpacing: 0 },
  notePreview: {
    minHeight: 72, padding: 12, borderRadius: 10,
    borderWidth: 1, borderColor: palette.field,
  },
  noteText: { fontSize: 16, lineHeight: 21, color: palette.ink },
  noteEditor: {
    flex: 1, minHeight: 0, margin: 12, padding: 12, borderRadius: 10,
    backgroundColor: palette.paper,
    borderWidth: 1, borderColor: palette.field, color: palette.ink,
    textAlignVertical: "top", fontSize: 16, lineHeight: 21,
  },
  quantity: {
    flex: 1,
    minWidth: 0,
    minHeight: 54,
    textAlign: "center",
    fontSize: 24,
    fontWeight: "700",
    color: palette.ink,
    backgroundColor: palette.paper,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: palette.field,
  },
  button: {
    minHeight: 48,
    minWidth: 54,
    paddingVertical: 11,
    paddingHorizontal: 16,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  primary: { backgroundColor: palette.blue },
  secondary: { backgroundColor: palette.tint },
  buttonText: { fontWeight: "700", fontSize: 16, textAlign: "center" },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.75 },
  footer: {
    width: "100%",
    maxWidth: 660,
    alignSelf: "center",
    gap: 8,
    padding: 12,
    borderTopWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.paper,
  },
  photo: { width: "100%", height: 144, borderRadius: 9 },
  receipt: {
    backgroundColor: palette.successBg,
    padding: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: palette.successLine,
    gap: 3,
  },
  success: { color: palette.success, fontSize: 15, fontWeight: "700" },
  savedCode: { color: palette.ink, fontSize: 20, fontWeight: "700" },
  warning: {
    color: palette.warning,
    backgroundColor: palette.warningBg,
    padding: 12,
    borderRadius: 9,
    fontSize: 15,
    lineHeight: 21,
  },
  error: {
    color: palette.danger,
    backgroundColor: palette.dangerBg,
    padding: 12,
    borderRadius: 9,
    fontSize: 16,
    lineHeight: 22,
  },
  mode: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.paper,
  },
  switch: {
    paddingVertical: 8,
    minWidth: 56,
    backgroundColor: palette.subtle,
    borderRadius: 20,
  },
  switchOn: { backgroundColor: palette.blue },
});
