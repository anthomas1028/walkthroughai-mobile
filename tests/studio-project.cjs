const fs = require("node:fs"),
  ts = require("typescript"),
  assert = require("node:assert/strict");
const m = {};
Function(
  "exports",
  ts.transpileModule(fs.readFileSync("lib/studio/project.ts", "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText,
)(m);
let j = m.create("Demo", "stockroom inventory");
j.photos = Array.from({ length: 16 }, (_, i) => ({ id: "view" + i }));
j.sample = j.photos.slice(0, 5).map((p) => p.id);
assert.equal(m.remaining(j).length, 5);
assert.throws(() => m.approve(j));
assert.throws(() => m.reserve(j, 1, 0.03));
j.allowed = true;
assert.throws(() => m.reserve(j, 34, 0.03));
let t = { id: "run1", version: 1, state: "running", ids: j.sample, usd: 0.03 };
j.runs = [t];
assert.equal(m.remaining(j).length, 0);
let response = {
  rows: j.sample.map((k) => ({ values: j.fields.map(() => ""), sources: [k] })),
  usage: { usd: 0.001 },
};
j = m.integrate(j, t, response);
assert.equal(m.cost(j), 0.001);
assert.equal(m.integrate(j, t, response).rows.length, 5);
assert.ok(m.checks(j).every((x) => !x.includes("Possible duplicate")));
assert.throws(() => m.approve(j), /empty/);
j.rows[0].values[0] = "A";
assert.equal(m.checks(j)[1].includes("Empty row"), true);
j = m.approve(j);
assert.equal(m.remaining(j).length, 11);
assert.deepEqual(
  m.groups(m.remaining(j)).map((x) => x.length),
  [5, 5, 1],
);
j.rows[0].values[0] = j.rows[1].values[0] = "A";
j.rows[0].values[2] = j.rows[1].values[2] = "001";
assert.ok(m.checks(j)[0].includes("Possible duplicate"));
j.rows[0].values[9] = "1";
j.rows[1].values[9] = "8";
let a = m.merge(j.rows[0], j.rows[1], j.fields);
assert.equal(a.sources.length, 2);
assert.equal(a.values[9], "");
assert.match(a.question, /differs/);
let k = m.nextVersion(j, m.plan(j), true);
assert.equal(k.rows.length, 0);
assert.equal(k.approved, false);
assert.equal(k.history[0].rows.length, 5);
assert.equal(m.cost(k), 0.001);
assert.throws(() => m.validate({ ...j, numbers: ["Supplier SKU"] }));
console.log(
  "Sample gate, reservations, duplicate rules, merges, history and replay passed",
);

assert.deepEqual(
  m.parsePlan(JSON.stringify({ ...m.plan(j), approved: true }), j.brief),
  m.plan(j),
);
assert.throws(() => m.parsePlan("{}", ""));
assert.throws(() =>
  m.parsePlan(JSON.stringify({ ...m.plan(j), numbers: ["Supplier SKU"] }), ""),
);
assert.doesNotMatch(
  m.planningPrompt({ ...j, fee: "PRIVATE", photos: [{ text: "PRIVATE" }] }),
  /PRIVATE/,
);
