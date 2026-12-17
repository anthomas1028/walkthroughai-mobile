const fs = require("node:fs"),
  vm = require("node:vm"),
  ts = require("typescript"),
  assert = require("node:assert/strict");
function transpile(path) {
  return ts.transpileModule(fs.readFileSync(path, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
}
const scans = {};
vm.runInNewContext(transpile("lib/barcode-scans.ts"), {
  exports: scans,
  Date,
  Error,
});
const original = {
  photo: "photo_001.jpg",
  part_number: "KEEP",
  manufacturer_part_number: "MFR-42",
  fastenal_part_number: "",
  notes: "Original label text",
  is_confirmed: true,
};
const scan = scans.scannedBarcode("000123", "code128");
const attached = scans.attachBarcode(original, scan);
assert.equal(attached.part_number, "KEEP");
assert.equal(attached.manufacturer_part_number, "MFR-42");
assert.equal(attached.fastenal_part_number, "");
assert.equal(attached.scanned_barcodes[0].value, "000123");
assert.equal(attached.is_confirmed, false);
assert.equal(scans.attachBarcode(attached, scan).scanned_barcodes.length, 1);
assert.equal(scans.removeBarcode(attached, scan).notes, original.notes);
assert.equal(
  scans.scanKey({ value: "048615968230", type: "upc_a" }),
  scans.scanKey({ value: "0048615968230", type: "ean13" }),
);
assert.throws(() => scans.scannedBarcode("bad\ncode", "code128"));
assert.equal(scans.displayBarcode("01CODE\x1d10LOT"), "01CODE[GS]10LOT");

function fixture(existing = [], options = {}) {
  const states = [],
    refs = [];
  let stateIndex = 0,
    refIndex = 0,
    effect = false,
    change;
  let permission = { granted: true, canAskAgain: true };
  const events = [],
    attachments = [],
    pictures = [],
    feedback = [],
    jsx = (type, props) => ({ type, props }),
    exports = {};
  const react = {
    useState: (initial) => {
      const index = stateIndex++;
      if (!(index in states)) states[index] = initial;
      return [
        states[index],
        (value) => {
          states[index] =
            typeof value === "function" ? value(states[index]) : value;
        },
      ];
    },
    useRef: (initial) => {
      const index = refIndex++;
      return (refs[index] ||= { current: initial });
    },
    useEffect: (fn) => {
      if (!effect) {
        effect = true;
        fn();
      }
    },
  };
  vm.runInNewContext(transpile("components/BarcodeScanner.tsx"), {
    exports,
    Error,
    require: (name) =>
      ({
        react,
        "../constants/workspace": require("./load-workspace.cjs"),
        "react-native-safe-area-context": { useSafeAreaInsets: () => ({ top: 59, bottom: 34, left: 0, right: 0 }) },
        "react/jsx-runtime": { jsx, jsxs: jsx },
        "expo-haptics": {
          notificationAsync: async (value) => feedback.push(value),
          NotificationFeedbackType: { Warning: "warning", Success: "success" },
        },
        "react-native": {
          Platform: { OS: "ios" },
          Modal: "Modal",
          KeyboardAvoidingView: "Keyboard",
          TextInput: "Input",
          ScrollView: "Scroll",
          StyleSheet: { create: (s) => s },
          useWindowDimensions: () => ({ width: 390, height: 844 }),
          Image: "Image",
          AppState: {
            currentState: "active",
            addEventListener: (_, callback) => {
              change = callback;
              return { remove() {} };
            },
          },
          Linking: { openSettings() {} },
          Pressable: "Button",
          Text: "Text",
          View: "View",
        },
        "expo-camera": {
          CameraView: "Camera",
          useCameraPermissions: () => [permission, async () => {}],
        },
        "../lib/barcode-scans": scans,
      })[name],
  });
  function render() {
    stateIndex = refIndex = 0;
    return exports.BarcodeScanner({
      existing,
      otherScans: [],
      blocked: false,
      onAttach: async (value, photo) => {
        if (options.fail) throw Error("Storage full");
        attachments.push(value);
        pictures.push(photo);
      },
      onBusy: (value) => events.push(value),
      ...options,
    });
  }
  function nodes(tree, type) {
    const result = [];
    const walk = (node) => {
      if (!node || typeof node !== "object") return;
      if (node.type === type) result.push(node);
      const children = node.props?.children;
      (Array.isArray(children) ? children : [children]).flat().forEach(walk);
    };
    walk(tree);
    return result;
  }
  return {
    render,
    nodes,
    attachments,
    pictures,
    feedback,
    events,
    setCamera: (value) => {
      refs[0].current = value;
    },
    background: () => change("background"),
    resume: () => change("active"),
    deny: () => {
      permission = { granted: false, canAskAgain: false };
    },
  };
}
(async () => {
  const f = fixture();
  let tree = f.render();
  assert.equal(f.nodes(tree, "Camera").length, 0);
  f.nodes(tree, "Button")[0].props.onPress();
  tree = f.render();
  const camera = f.nodes(tree, "Camera")[0];
  assert(camera);
  camera.props.onBarcodeScanned({ data: "000123", type: "code128" });
  camera.props.onBarcodeScanned({
    data: "SHOULD-NOT-REPLACE-FIRST",
    type: "code128",
  });
  assert.equal(
    f.attachments.length,
    0,
    "Camera events must never silently attach a code",
  );
  tree = f.render();
  assert.equal(f.nodes(tree, "Camera").length, 0, "Pause after first result");
  const attach = f
    .nodes(tree, "Button")
    .find(
      (button) =>
        button.props.children?.props?.children === "Attach code to this item",
    );
  await Promise.all([attach.props.onPress(), attach.props.onPress()]);
  assert.equal(
    f.attachments.length,
    1,
    "Repeated attach taps must not duplicate the action",
  );
  assert.equal(f.attachments[0].value, "000123");
  const duplicate = fixture([scan]);
  tree = duplicate.render();
  duplicate.nodes(tree, "Button")[0].props.onPress();
  tree = duplicate.render();
  duplicate
    .nodes(tree, "Camera")[0]
    .props.onBarcodeScanned({ data: "000123", type: "code128" });
  tree = duplicate.render();
  assert(
    !duplicate
      .nodes(tree, "Button")
      .some(
        (b) =>
          b.props.accessibilityLabel === "Attach code to this item" &&
          !b.props.disabled,
      ),
  );
  assert(JSON.stringify(tree).includes("Already attached"));
  const paused = fixture();
  tree = paused.render();
  paused.nodes(tree, "Button")[0].props.onPress();
  paused.background();
  assert.equal(paused.nodes(paused.render(), "Camera").length, 0);
  paused.resume();
  assert.equal(paused.nodes(paused.render(), "Camera").length, 1);
  const denied = fixture();
  denied.deny();
  tree = denied.render();
  denied.nodes(tree, "Button")[0].props.onPress();
  assert.equal(denied.nodes(denied.render(), "Camera").length, 0);
  const continuous = fixture([], { continuous: true, allowLabelPhoto: true });
  tree = continuous.render();
  continuous.nodes(tree, "Button")[0].props.onPress();
  tree = continuous.render();
  continuous.setCamera({
    takePictureAsync: async () => ({
      uri: "file:///label.jpg",
      width: 1800,
      height: 2400,
    }),
  });
  continuous
    .nodes(tree, "Camera")[0]
    .props.onBarcodeScanned({ data: "FIRST", type: "code128" });
  tree = continuous.render();
  assert.equal(continuous.feedback[0], "success");
  continuous.nodes(tree, "Input").find(n => n.props.accessibilityLabel === "Notes (optional)").props.onChangeText("Back of label");
  continuous
    .nodes(tree, "Button")
    .find((b) => b.props.accessibilityLabel === "Increase counted quantity")
    .props.onPress();
  tree = continuous.render();
  await continuous
    .nodes(tree, "Button")
    .find(
      (b) => b.props.children?.props?.children === "Add label photo (optional)",
    )
    .props.onPress();
  tree = continuous.render();
  assert.equal(
    continuous.nodes(tree, "Camera")[0].props.onBarcodeScanned,
    undefined,
    "Photo mode never scans a different label",
  );
  await continuous
    .nodes(tree, "Button")
    .find((b) => b.props.accessibilityLabel === "Take label photo")
    .props.onPress();
  tree = continuous.render();
  assert.equal(continuous.nodes(tree, "Image").length, 1);
  await continuous
    .nodes(tree, "Button")
    .find((b) => b.props.children?.props?.children === "Save & next")
    .props.onPress();
  tree = continuous.render();
  assert(
    JSON.stringify(tree).includes("Last saved"),
    "Successful save shows last saved receipt",
  );
  assert.equal(continuous.attachments[0].quantity, 2);
  assert.equal(continuous.attachments[0].notes, "Back of label");
  assert.equal(continuous.pictures[0].uri, "file:///label.jpg");
  assert(
    continuous.nodes(tree, "Camera")[0].props.onBarcodeScanned,
    "Ready for next scan without reopening",
  );
  assert.equal(
    continuous.events.at(-1),
    true,
    "Capture screen stays locked until scanner closes",
  );
  continuous
    .nodes(tree, "Camera")[0]
    .props.onBarcodeScanned({ data: "SECOND", type: "code128" });
  tree = continuous.render();
  await continuous
    .nodes(tree, "Button")
    .find((b) => b.props.children?.props?.children === "Save & next")
    .props.onPress();
  assert.equal(continuous.attachments[1].quantity, 1);
  assert.equal(
    continuous.pictures[1],
    undefined,
    "Next scan must not inherit previous photo",
  );
  const failure = fixture([], { continuous: true, fail: true });
  tree = failure.render();
  failure.nodes(tree, "Button")[0].props.onPress();
  tree = failure.render();
  failure
    .nodes(tree, "Camera")[0]
    .props.onBarcodeScanned({ data: "RETRY", type: "code128" });
  tree = failure.render();
  await failure
    .nodes(tree, "Button")
    .find((b) => b.props.children?.props?.children === "Save & next")
    .props.onPress();
  assert.equal(failure.attachments.length, 0);
  assert(
    failure
      .nodes(failure.render(), "Button")
      .find((b) => b.props.children?.props?.children === "Save & next"),
    "Failed save keeps scanned code available for retry",
  );
  function button(f, label) {
    const found = f
      .nodes(f.render(), "Button")
      .find((b) => b.props.accessibilityLabel === label);
    assert(found, "Missing control " + label);
    return found.props;
  }
  function start(f) {
    f.nodes(f.render(), "Button")[0].props.onPress();
    assert.equal(f.nodes(f.render(), "Modal").length, 1);
  }
  function reader(f) {
    return f.nodes(f.render(), "Camera")[0].props.onBarcodeScanned;
  }
  const qr = { data: "*BN00000TEST01", type: "qr" };
  const noteField = f => f.nodes(f.render(), "Input").find(node => node.props.accessibilityLabel === "Notes (optional)").props;
  const noteOptions = { continuous: true, nextOrder: 7, fail: true, allowLabelPhoto: true };
  const notes = fixture([], noteOptions);
  start(notes);
  reader(notes)(qr);
  assert.equal(noteField(notes).multiline, true);
  assert.equal(noteField(notes).value, "");
  // Focus arrives before the iPhone keyboard finishes resizing the form.
  const form = notes.render();
  const viewport = notes.nodes(form, "Scroll")[0].props;
  const [card, row] = notes.nodes(form, "View").filter(n => n.props.onLayout);
  const [qty, memo] = notes.nodes(form, "Input");
  const size = (y, height) => ({ nativeEvent: { layout: { y, height } } });
  let offset = 0;
  viewport.ref.current = { scrollTo: ({ y }) => { offset = y; } };
  viewport.onLayout(size(0, 620));
  card.props.onLayout(size(210, 280));
  row.props.onLayout(size(48, 54));
  memo.props.onLayout(size(145, 72));
  memo.props.onFocus();
  viewport.onLayout(size(0, 291));
  assert(offset <= 355 && offset + 291 >= 427, "Notes above actions");
  memo.props.onLayout(size(145, 150));
  viewport.onLayout(size(0, 172));
  assert(offset <= 355 && offset + 172 >= 505, "Expanded notes visible");
  qty.props.onFocus();
  memo.props.onBlur();
  viewport.onLayout(size(0, 135));
  assert(offset <= 258 && offset + 135 >= 312, "Quantity visible after keyboard switch");
  qty.props.onBlur();
  offset = 0;
  viewport.onLayout(size(0, 620));
  assert.equal(offset, 0, "No scroll after blur");
  noteField(notes).onChangeText("  Rack 9\nTop shelf  ");
  await button(notes, "Save & next").onPress();
  assert.equal(noteField(notes).value, "  Rack 9\nTop shelf  ", "Keep note after write failure");
  noteOptions.fail = false;
  await button(notes, "Save & next").onPress();
  assert.equal(notes.attachments[0].notes, "Rack 9\nTop shelf");
  assert.equal(notes.attachments[0].scan_order, 7);
  noteOptions.nextOrder = 8;
  reader(notes)({data: "000011", type: "code128"});
  assert.equal(noteField(notes).value, "", "Next code starts with an empty note");
  noteField(notes).onChangeText("Do not carry over");
  button(notes, "Scan again").onPress();
  reader(notes)({data: "000012", type: "code128"});
  assert.equal(noteField(notes).value, "");
  noteField(notes).onChangeText("Press 4");
  await button(notes, "Save & next").onPress();
  assert.equal(notes.attachments[1].notes, "Press 4");
  assert.equal(notes.attachments[1].scan_order, 8);
  reader(notes)({data: "A", type: "qr"});
  noteField(notes).onChangeText("    ");
  await button(notes, "Save & next").onPress();
  assert(!("notes" in notes.attachments[2]), "Omit blank notes");
  console.log("PASS: optional QR and barcode notes, retry, multiline input and no note carryover.");
  const qrFixture = fixture([], { continuous: true, allowLabelPhoto: true });
  start(qrFixture);
  const getTypes = () => qrFixture.nodes(qrFixture.render(), "Camera")[0].props.barcodeScannerSettings.barcodeTypes;
  assert(getTypes().includes("qr") && getTypes().includes("code128"));
  assert(qrFixture.nodes(qrFixture.render(), "View").some(v => v.props.style?.[1]?.paddingTop === 59));
  const oldAuto = reader(qrFixture);
  button(qrFixture, "Barcode only").onPress();
  assert(!getTypes().includes("qr"));
  oldAuto(qr);
  reader(qrFixture)(qr);
  assert(reader(qrFixture), "A QR must never take a barcode-only slot");
  button(qrFixture, "QR code only").onPress();
  assert.deepEqual([...getTypes()], ["qr"]);
  reader(qrFixture)({ data: "OTHER", type: "code128" });
  reader(qrFixture)(qr);
  assert(JSON.stringify(qrFixture.render()).includes("QR code detected"));
  assert.equal(qrFixture.attachments.length, 0);
  button(qrFixture, "Increase counted quantity").onPress();
  await button(qrFixture, "Save & next").onPress();
  assert.equal(qrFixture.attachments[0].quantity, 2);
  assert.equal(qrFixture.attachments[0].value, qr.data);
  assert.equal(qrFixture.attachments[0].type, "qr");
  assert.deepEqual([...getTypes()], ["qr"]);
  reader(qrFixture)(qr);
  assert(reader(qrFixture), "Skip an already saved QR while it remains visible");
  button(qrFixture, "Detect both formats").onPress();
  button(qrFixture, "Auto-save single items").onPress();
  reader(qrFixture)({ data: "000023", type: "qr" });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(qrFixture.attachments[1].value, "000023");
  reader(qrFixture)({ data: "https://example.invalid/part", type: "qr" });
  assert.equal(qrFixture.attachments.length, 2, "Links require explicit review");
  assert(JSON.stringify(qrFixture.render()).includes("https://example.invalid/part"));
  button(qrFixture, "Scan again").onPress();
  reader(qrFixture)({ data: "bad\ncode", type: "qr" });
  assert(reader(qrFixture));
  assert.throws(() => scans.scannedBarcode("x".repeat(513), "qr"));
  const single = fixture();
  start(single);
  reader(single)(qr);
  noteField(single).onChangeText("Item-specific");
  await button(single, "Attach code to this item").onPress();
  assert.equal(single.attachments[0].notes, "Item-specific");
  assert.equal(single.attachments[0].value, qr.data);
  const withQR = scans.attachBarcode(original, single.attachments[0]);
  assert.equal(withQR.part_number, original.part_number);
  assert.equal(scans.removeBarcode(withQR, single.attachments[0]).notes, original.notes);
  console.log("PASS: Auto, QR and barcode filters, review, counts, re-scans, link confirmation and QR attachment.");
  const first = { data: "0012000018770", type: "ean13" },
    equivalent = { data: "012000018770", type: "upc_a" },
    second = { data: "0000456", type: "code128" };
  const manual = fixture([], { continuous: true, allowLabelPhoto: true });
  start(manual);
  const stale = reader(manual);
  stale(first);
  assert.equal(
    manual.nodes(manual.render(), "Camera").length,
    0,
    "Stop showing a live camera while waiting for a save",
  );
  assert(JSON.stringify(manual.render()).includes("Not saved yet"));
  const field = manual.nodes(manual.render(), "Input")[0].props;
  field.onChangeText("0");
  assert(button(manual, "Save & next").disabled);
  field.onChangeText("10000");
  assert(button(manual, "Save & next").disabled);
  field.onChangeText("127");
  button(manual, "Close scanner").onPress();
  assert(button(manual, "Discard and close"));
  button(manual, "Keep reviewing").onPress();
  await button(manual, "Save & next").onPress();
  assert.equal(manual.attachments[0].quantity, 127);
  stale(second);
  assert(reader(manual), "Old camera callbacks cannot take the next slot");
  reader(manual)(equivalent);
  assert(reader(manual), "Do not lock on a just-saved UPC alias");
  reader(manual)(second);
  assert.equal(manual.nodes(manual.render(), "Input")[0].props.value, "1");
  button(manual, "Scan again").onPress();
  button(manual, "Close scanner").onPress();
  assert.equal(manual.events.at(-1), false);
  const quick = fixture([], {
    continuous: true,
    otherScans: [{ value: "OTHER", type: "code128" }],
  });
  start(quick);
  button(quick, "Auto-save single items").onPress();
  const rapid = reader(quick);
  rapid(first);
  rapid(first);
  rapid(second);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(quick.attachments.length, 1);
  reader(quick)(equivalent);
  assert.equal(quick.attachments.length, 1);
  reader(quick)(second);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(quick.attachments.length, 2);
  assert.equal(quick.attachments[1].quantity, 1);
  reader(quick)({ data: "OTHER", type: "code128" });
  assert.equal(
    quick.attachments.length,
    2,
    "Cross-area matches need review even in quick mode",
  );
  assert(JSON.stringify(quick.render()).includes("another area"));
  button(quick, "Close scanner").onPress();
  button(quick, "Discard and close").onPress();
  start(quick);
  assert.equal(
    button(quick, "Auto-save single items").accessibilityState.checked,
    false,
  );
  const retryOptions = { continuous: true, fail: true };
  const retry = fixture([], retryOptions);
  start(retry);
  button(retry, "Auto-save single items").onPress();
  reader(retry)(first);
  await new Promise((resolve) => setImmediate(resolve));
  assert(button(retry, "Save & next"));
  assert(JSON.stringify(retry.render()).includes("Storage full"));
  assert(!JSON.stringify(retry.render()).includes("Last saved"));
  retryOptions.fail = false;
  await button(retry, "Save & next").onPress();
  assert.equal(retry.attachments[0].value, first.data);
  assert.equal(
    button(retry, "Auto-save single items").accessibilityState.checked,
    false,
  );
  let finish,
    calls = 0;
  const slow = fixture([], {
    continuous: true,
    onAttach: () => {
      calls++;
      return new Promise((resolve) => {
        finish = resolve;
      });
    },
  });
  start(slow);
  button(slow, "Auto-save single items").onPress();
  const beforeSave = reader(slow);
  beforeSave(first);
  beforeSave(second);
  assert.equal(calls, 1);
  assert(!JSON.stringify(slow.render()).includes("Last saved"));
  assert(button(slow, "Close scanner").disabled);
  reader(slow)(second);
  assert.equal(
    calls,
    1,
    "Keep the camera running but ignore frames during a pending write",
  );
  finish();
  await new Promise((resolve) => setImmediate(resolve));
  assert(JSON.stringify(slow.render()).includes("Last saved"));
  assert(reader(slow));
  const late = fixture();
  start(late);
  const oldRead = reader(late);
  button(late, "Close scanner").onPress();
  start(late);
  oldRead(first);
  assert(reader(late), "Ignore callbacks from the previous session");
  console.log(
    "PASS: leading zeros, separate fields, duplicate detection, explicit attachment, rapid-tap protection, camera permissions and background pause.",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
