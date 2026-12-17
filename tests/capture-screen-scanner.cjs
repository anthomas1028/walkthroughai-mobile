const fs = require('node:fs'), vm = require('node:vm'), ts = require('typescript'), assert = require('node:assert/strict');
const compile = path => ts.transpileModule(fs.readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;
const scans = {}; vm.runInNewContext(compile('lib/barcode-scans.ts'), { exports: scans, Date, Error });
const capture = {}; vm.runInNewContext(compile('lib/capture-scans.ts'), { exports: capture, require: () => scans, Error });
const scan = scans.scannedBarcode('000123', 'code128');
let group = capture.addAreaScan({ id: 'area', name: 'Unassigned', photos: [] }, scan, 'stable-1');
assert.equal(capture.addAreaScan(group, scan, 'duplicate').scans.length, 1);
const rows = capture.captureScanRows([group]);
assert.equal(rows[0].photo, 'scan_stable-1'); assert.equal(rows[0].scanned_barcodes[0].value, '000123');
assert.equal(rows[0].part_number, ''); assert.equal(rows[0].manufacturer_part_number, ''); assert.equal(rows[0].fastenal_part_number, '');
assert.equal(capture.captureScanRows([JSON.parse(JSON.stringify(group))])[0].photo, rows[0].photo);

const qr = { ...scans.scannedBarcode('*BN00000TEST01', 'qr'), quantity: 5 };
const rack = capture.addAreaScan({ name: 'Rack 2', photos: [] }, qr, 'qr-test');
const qrRows = capture.captureScanRows([JSON.parse(JSON.stringify(rack))]);
assert.equal(qrRows[0].scanned_barcodes[0].value, qr.value);
assert.equal(qrRows[0].scanned_barcodes[0].quantity, 5);
assert.equal(qrRows[0].location, 'Rack 2');
assert.equal(qrRows[0].part_number, '');
assert.match(qrRows[0].description, /QR code/);
assert.equal(capture.addAreaScan(rack, qr, 'twice').scans.length, 1);
const photoQR = capture.captureScanRows([{ name: rack.name, photos: [{id:'p'}], scans: [{...qr,id:'q',labelPhotoId:'p'}] }]);
const combined = capture.mergeCaptureScans([{photo:'photo_001.jpg',part_number:'PRINTED-42'}], photoQR);
assert.equal(combined[0].part_number, 'PRINTED-42');
assert.equal(combined[0].scanned_barcodes[0].value, qr.value);

const states = [], refs = []; let si = 0, ri = 0, pushed, alert;
const exported = {}, design = {};
vm.runInNewContext(compile('constants/design.ts'), { exports: design, require: () => require('./load-workspace.cjs') });
const jsx = (type, props) => typeof type === 'function' ? type(props) : ({ type, props });
const stubs = { '../lib/pick-photo-zip': {}, '../lib/import-photo-zip': {}, "../lib/back-navigation": {useBackTo:()=>()=>{}}, '../lib/api': { API_BASE_URL: 'https://example.invalid', apiFetch: async () => { throw Error('Unexpected API call'); } },
  '../lib/polished-styles': { createPolishedStyles: styles => styles },
  '../components/PhotoExport': { PhotoExport: () => null }, 'expo-camera': { CameraView: 'Camera' },
  '../constants/workspace': require('./load-workspace.cjs'),
  '../components/WorkspaceScreen': { WorkspaceScreen: 'View' },
  '../components/AppBackdrop': { AppBackdrop: () => null },
  '../components/BarcodeScanner': { BarcodeScanner: props => ({ type: 'AreaScanner', props }) },
  '../components/ScannedBarcodes': { ScannedBarcodes: props => ({ type: 'Log', props }) },
  '../lib/barcode-scans': scans, '../lib/capture-scans': capture,
  '../lib/capture-drafts': { saveCaptureDraft: async () => {} },
  '../constants/design': design, '../hooks/use-connection': { useConnection: () => ({ connection: 'offline' }) },
  '../contexts/AuthContext': { useAuth: () => ({ session: { user: { id: 'user-a' } } }) },
  '../lib/drafts': { draftKey: () => 'fixture-key', storeGroups: async (_, groups) => groups, writeDraft: async () => {}, restoreGroups: async () => [] },
  '../lib/alerts': { Alert: { alert: (...args) => { alert = args; } } },
  '@expo/vector-icons': { Ionicons: 'Icon' }, 'expo-image-picker': {},
  'expo-router': { router: { push: value => { pushed = value; } }, useLocalSearchParams: () => ({ customerId: '7', customerName: 'TAT Limco' }) },
  react: { useState: initial => { const i = si++; if (!(i in states)) states[i] = i === 0 ? true : i === 1 ? [{ id: 'area', name: 'Unassigned', photos: [] }] : initial; return [states[i], value => { states[i] = typeof value === 'function' ? value(states[i]) : value; }]; }, useRef: value => refs[ri++] ||= { current: value }, useMemo: fn => fn(), useEffect: () => {} },
  'react/jsx-runtime': { jsx, jsxs: jsx },
  'react-native': { ActionSheetIOS: {}, Image: 'Image', KeyboardAvoidingView: 'Keyboard', Modal: 'Modal', Platform: { OS: 'ios' }, Pressable: 'Button', ScrollView: 'Scroll', StyleSheet: { create: value => value }, Text: 'Text', TextInput: 'Input', View: 'View', useWindowDimensions: () => ({ width: 393, height: 852 }) },
  'react-native-safe-area-context': { SafeAreaView: 'Safe', useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
};
vm.runInNewContext(compile('app/walkthrough.tsx'), { exports: exported, require: name => { if (!(name in stubs)) throw Error(name); return stubs[name]; }, Date, Math, Promise, Error, setTimeout });
function render() { si = ri = 0; return exported.default(); }
function find(tree, type) { const values = []; const walk = node => { if (!node || typeof node !== 'object') return; if (node.type === type) values.push(node); const children = node.props?.children; (Array.isArray(children) ? children : [children]).flat().forEach(walk); }; walk(tree); return values; }
(async () => {
  let tree = render(); const scanner = find(tree, 'AreaScanner')[0];
  assert(scanner, 'The capture screen must show a scanner even with zero photos');
  assert.equal(scanner.props.blocked, false); assert.equal(scanner.props.attachLabel, 'Save scan in this area');
  await scanner.props.onAttach({ ...scan, quantity: 4 }, { uri: 'file:///label.jpg', width: 1800, height: 2400 }); tree = render();
  const captured = states[1][0]; assert.equal(captured.photos.length, 1); assert.equal(captured.scans[0].quantity, 4); assert.equal(captured.scans[0].labelPhotoId, captured.photos[0].id);
  const linked = capture.captureScanRows([captured]); assert.equal(linked[0].photo, 'photo_001.jpg');
  const recognized = [{ photo: 'photo_001.jpg', manufacturer_part_number: 'KEEP', notes: 'OCR evidence' }];
  const merged = capture.mergeCaptureScans(recognized, linked); assert.equal(merged.length, 1); assert.equal(merged[0].manufacturer_part_number, 'KEEP'); assert.equal(merged[0].scanned_barcodes[0].quantity, 4); assert(merged[0].notes.includes('Counted quantity: 4'));
  const ambiguous = capture.mergeCaptureScans([...recognized, { photo: 'photo_001.jpg', manufacturer_part_number: 'OTHER' }], linked); assert.equal(ambiguous.length, 3, 'Multiple OCR products require review before assigning scan');
  const continueButton = find(tree, 'Button').find(button => button.props.onPress?.name === 'continueToUpload');
  assert(continueButton); assert.equal(continueButton.props.disabled, false, 'Scan-only capture must be able to continue');
  await continueButton.props.onPress(); assert.equal(pushed.pathname, '/upload'); assert.equal(pushed.params.savedDraft, 'true');
  // Reproduce the reported state: three saved scans, zero photos, scanner open.
  states[1] = [{ id: 'area', name: 'Unassigned', photos: [], scans: [
    { ...scan, id: '1' }, { ...scan, value: 'SECOND', id: '2' }, { ...scan, value: 'THIRD', id: '3' },
  ] }];
  tree = render(); find(tree, 'AreaScanner')[0].props.onBusy(true); tree = render();
  pushed = undefined;
  const openContinue = find(tree, 'Button').find(button => button.props.onPress?.name === 'continueToUpload');
  assert.equal(openContinue.props.disabled, false, 'An open idle scanner must not disable Continue');
  await openContinue.props.onPress();
  assert.equal(pushed, undefined, 'Ask before leaving an unsaved scan');
  assert.equal(alert[0], 'Finish scanning?');
  assert.equal(alert[2][0].text, 'Keep scanning');
  alert[2][1].onPress(); await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(pushed.pathname, '/upload'); assert.equal(states[1][0].scans.length, 3);
  // Older drafts store areas in creation order, including photos used for report numbering.
  const oldArea = { id: 'first', name: 'First', photos: [] };
  const nextArea = { id: 'second', name: 'Second', photos: [] };
  states[1] = [oldArea, nextArea];
  const areaNames = () => find(render(), 'AreaScanner').map(node => node.props.title);
  assert.deepEqual(areaNames(), ['Scan in Second', 'Scan in First']);
  tree = render();
  find(tree, 'Button').find(button => button.props.onPress?.name === 'openCreateAreaModal').props.onPress();
  const areaInput = () => find(render(), 'Input').find(input => input.props.placeholder === 'Example: Maintenance Area');
  areaInput().props.onChangeText('Third');
  areaInput().props.onSubmitEditing();
  assert.deepEqual(areaNames(), ['Scan in Third', 'Scan in Second', 'Scan in First']);
  assert.deepEqual(Array.from(states[1], area => area.name), ['First', 'Second', 'Third']);

  tree = render();
  const offsets = [];
  find(tree, 'Scroll')[0].props.ref.current = { scrollTo: ({ y }) => offsets.push(y) };
  const layout = () => find(render(), 'View').find(view => view.props.onLayout).props.onLayout({ nativeEvent: { layout: { y: 212 } } });
  layout();
  // A capture in an older area must neither move its card nor scroll back to the latest area.
  const olderScanner = find(render(), 'AreaScanner').find(node => node.props.title === 'Scan in First');
  await olderScanner.props.onAttach({ ...scan, value: 'NEW' });
  layout();
  assert.deepEqual(offsets, [212]);
  assert.deepEqual(areaNames(), ['Scan in Third', 'Scan in Second', 'Scan in First']);
  console.log('PASS: visible area scanner at zero photos, offline scan save, stable scan identity, no invented part numbers and scan-only continuation.');
  const readyIndex = 0;
  const groupsIndex = readyIndex + 1;
  // Return to a previous area, add notes, then restore with the same camera timestamps.
  states[groupsIndex] = [{id:'a',name:'West',photos:[]}, {id:'b',name:'East',photos:[]}];
  const getLog = () => find(render(), 'Log')[0].props;
  const area = name => find(render(), 'AreaScanner').find(node => node.props.title === 'Scan in ' + name).props;
  const when = '2026-12-17T14:30:01.012Z';
  await area('West').onAttach({ ...qr, value:'Z9', captured_at:when, notes:'Slot 1' });
  await area('East').onAttach({ ...scan, value:'002', captured_at:when }, {uri:'file:///east.jpg', width:800, height:900});
  await area('West').onAttach({ ...qr, value:'A1', captured_at:when }, {uri:'file:///west.jpg', width:800, height:900});
  assert.equal(area('East').nextOrder, 4);
  assert.deepEqual(Array.from(getLog().scans, s => s.value), ['Z9','002','A1']);
  getLog().onNoteChange(getLog().scans[1], 'Slot 2');
  const groups = JSON.parse(JSON.stringify(states[groupsIndex]));
  const rows = capture.captureScanRows(groups);
  assert.deepEqual(Array.from(rows, r => r.scanned_barcodes[0].scan_order), [1,2,3]);
  const output = capture.mergeCaptureScans([
    {photo:'photo_001.jpg', manufacturer_part_number:'WEST'},
    {photo:'photo_999.jpg', description:'Unscanned'},
    {photo:'photo_002.jpg', manufacturer_part_number:'EAST'},
  ], rows);
  assert.equal(output[1].description,'Unscanned');
  const byScan = output.filter(r => r.scanned_barcodes);
  assert.deepEqual(Array.from(byScan, r => r.scanned_barcodes[0].value), ['Z9','002','A1']);
  assert.deepEqual(Array.from(byScan, r => r.scanned_barcodes[0].notes), ['Slot 1','Slot 2',undefined]);
  assert.deepEqual(Array.from(byScan, r => r.manufacturer_part_number), ['','EAST','WEST']);
  assert.equal(byScan[1].photo,'photo_002.jpg');
  assert.equal(byScan[1].notes.match(/Camera scan/g).length, 1);
  getLog().onRemove(getLog().scans[1]);
  assert.deepEqual(Array.from(getLog().scans, s => s.scan_order),[1,3]);
  assert.equal(area('West').nextOrder, 4);
  const older = [{name:'A', scans:[{...qr, id:'1', captured_at:'2026-10-15T12:30:01.000Z'},
    {...qr,id:'3', captured_at:'2026-10-15T12:30:03.000Z'}]},
    {name:'B', scans:[{...scan,id:'2', captured_at:'2026-10-15T12:30:02.000Z'}]}];
  assert.deepEqual(Array.from(capture.captureLog(older), r => r.id), ['1','2','3']);
  console.log('PASS: global scan order, equal timestamps, older drafts, photo links, edits and removals.');
  const savedGroup = { id: 'saved', name: 'Saved area', photos: [], scans: [scan] };
  let restored = [savedGroup];
  let effects = [];
  let wentBack = false;
  stubs.react.useEffect = effect => effects.push(effect);
  stubs['../lib/drafts'].restoreGroups = async () => restored;
  stubs['../lib/capture-drafts'].captureDrafts = async () => [];
  stubs['../lib/back-navigation'].useBackTo = () => () => { wentBack = true; };
  stubs['expo-router'].useLocalSearchParams = () => ({ customerId: '7', resumeCapture: 'items' });
  async function openShortcut() {
    alert = undefined;
    effects = [];
    render();
    const restoreEffect = effects.find(effect => effect.toString().includes('restoreGroups'));
    assert.ok(restoreEffect, 'Expected the capture restore effect');
    restoreEffect();
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  await openShortcut();
  assert.equal(alert, undefined, 'Resume should reopen an existing scan-only draft directly');
  assert.equal(states[groupsIndex][0], savedGroup);
  assert.equal(states[readyIndex], true);
  restored = null;
  await openShortcut();
  assert.equal(alert[0], 'Saved items unavailable');
  assert.equal(states[readyIndex], false, 'Autosave must stay paused for a missing capture');
  alert[2].find(button => button.text === 'Go back').onPress();
  assert.equal(wentBack, true);
  assert.equal(states[readyIndex], false);
  console.log('PASS: resume restores a scan-only draft and protects a missing capture from empty autosaves.');
})().catch(error => { console.error(error); process.exitCode = 1; });
