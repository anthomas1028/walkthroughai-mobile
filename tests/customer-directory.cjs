const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const vm = require("node:vm");
const api = {};
vm.runInNewContext(
  ts.transpileModule(fs.readFileSync("lib/customer-directory.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
  { exports: api },
);
for (const [name, expected] of [
  [" Jasper Products ", "jasper"],
  ["Pepsi Cola", "pepsi"],
  ["TAT Limco", "tat"],
  ["WeldCo – Durant", "weldco"],
  ["TEST - Andrew", null],
  ["WeldCo - Dallas", null],
  ["Jasper Products Supply", null],
  ["PepsiCo", null],
  ["constructor", null],
]) {
  assert.equal(api.brandFor(name), expected, name);
  if (expected) assert.ok(fs.statSync("assets/customer-logos/" + expected + ".png").size > 1000);
}
for (const [name, expected] of [
  ["TEST - Andrew", "TA"],
  ["Acme", "AC"],
  ["Élan Tools", "ÉT"],
  ["", "CO"],
])
  assert.equal(api.initials(name), expected);
for (const [width, scale, columns, sidebar] of [
  [320, 1, 1, false],
  [390, 1, 2, false],
  [390, 1.5, 1, false],
  [768, 1, 2, false],
  [1024, 1, 2, true],
  [1440, 1, 3, true],
  [1024, 1.6, 2, false],
]) {
  const actual = api.directoryLayout(width, scale);
  assert.equal(actual.columns, columns);
  assert.equal(actual.sidebar, sidebar);
}
console.log("PASS customer logo matching, initials and responsive layouts");
