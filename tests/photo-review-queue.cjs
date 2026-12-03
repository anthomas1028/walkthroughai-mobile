const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

const state = [];
let hook = 0;
const react = {
  useMemo: callback => callback(),
  useState(initial) {
    const index = hook++;
    if (!(index in state)) state[index] = initial;
    return [state[index], value => { state[index] = value; }];
  },
};
const jsx = (type, props) => ({ type, props });
const modules = {
  '../constants/workspace': require('./load-workspace.cjs'),
  react,
  'react/jsx-runtime': { jsx, jsxs: jsx },
  'react-native': { Pressable: 'button', View: 'view', Text: 'text', StyleSheet: { create: value => value } },
  './LabelSourcePhoto': { LabelSourcePhoto: 'sourcePhoto' },
};
const context = { exports: {}, require: name => modules[name] };
const source = fs.readFileSync('components/PhotoReviewQueue.tsx', 'utf8');
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
} }).outputText, context);
const { reviewReasons, PhotoReviewQueue } = context.exports;
assert.deepEqual(Array.from(reviewReasons({})), ['Missing description', 'Missing part number']);
assert.deepEqual(Array.from(reviewReasons({ description: 'Screw', vendor_part_number: '0812' })), ['Missing vendor']);
assert.deepEqual(Array.from(reviewReasons({ description: 'Screw', part: { observed_numbers: ['0087'] } })), []);

const originals = [
  { id: 10, item_number: 1, photo: 'photo_002.jpeg', source_bbox: [0, 0, 80, 60] },
  { id: 24, item_number: 2, photo: 'photo_002.jpeg', source_bbox: [80, 60, 90, 100], part: { possible_duplicate_lines: [3] } },
  { id: 31, item_number: 3, photo: 'photo_003.jpeg', description: 'Washer' },
];
let opened;
function render() {
  hook = 0;
  const root = PhotoReviewQueue({ items: originals.slice(0, 2), originals, inventory: originals,
    photosFor: row => [{ name: row.photo, item_id: row.id, uri: 'https://example.org/photo' }],
    open: row => { opened = row.id; } });
  const nodes = [];
  function visit(value) {
    if (Array.isArray(value)) return value.forEach(visit);
    if (!value || typeof value !== 'object') return;
    nodes.push(value);
    visit(value.props.children);
  }
  visit(root);
  return nodes;
}
let nodes = render();
assert.equal(nodes.filter(n => n.type === 'button').length, 1);
nodes.find(n => n.type === 'button').props.onPress();
nodes = render();
assert.deepEqual(nodes.find(n => n.type === 'sourcePhoto').props.box, originals[0].source_bbox);
nodes.filter(n => n.props.accessibilityState && 'selected' in n.props.accessibilityState)[1].props.onPress();
nodes = render();
assert.deepEqual(nodes.find(n => n.type === 'sourcePhoto').props.box, originals[1].source_bbox);
nodes.filter(n => n.type === 'button').at(-1).props.onPress();
assert.equal(opened, originals[2].id);
console.log('PASS photo grouping, reason display, line selection, source bounds and duplicate comparison');
