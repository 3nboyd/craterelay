const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
function load(name) {
  const output = ts.transpileModule(
    fs.readFileSync(`ui/src/${name}.ts`, "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText;
  const module = { exports: {} };
  new Function("module", "exports", output)(module, module.exports);
  return module.exports;
}
const { reorderEntries, reorderError } = load("dragging");
const { parseKey, keyDisplay, keyInterval } = load("keys");
const entries = () =>
  ["a", "b", "c", "d", "e"].map((trackId) => ({
    trackId,
    locked: false,
    transitionLocked: false,
  }));
const ids = (rows) => rows.map((e) => e.trackId);
test("group moves retain set order and do not mutate the source", () => {
  const before = entries();
  const next = reorderEntries(before, ["d", "b"], "e");
  assert.deepEqual(ids(next), ["a", "c", "b", "d", "e"]);
  assert.deepEqual(ids(before), ["a", "b", "c", "d", "e"]);
  assert.equal(reorderError(before, next), null);
  assert.equal(reorderEntries(before, ["b"], "b"), before);
  assert.equal(reorderEntries(before, ["missing"], null), before);
});
test("moves preserve fixed positions, endpoints, and adjacent pairs", () => {
  const fixed = entries();
  fixed[1].locked = true;
  assert.ok(reorderError(fixed, reorderEntries(fixed, ["a"], null)));
  const first = entries();
  first[0].anchor = { kind: "progress", value: "0" };
  assert.ok(reorderError(first, reorderEntries(first, ["a"], null)));
  const last = entries();
  last[4].anchor = { kind: "progress", value: "100" };
  assert.ok(reorderError(last, reorderEntries(last, ["e"], "a")));
  const pair = entries();
  pair[1].transitionLocked = true;
  assert.ok(reorderError(pair, reorderEntries(pair, ["b"], null)));
  assert.equal(
    reorderError(pair, reorderEntries(pair, ["c", "b"], null)),
    null,
  );
  assert.ok(reorderError(entries(), entries().slice(1)));
});
test("manual moves carry act breaks and sections with their songs", () => {
  const before = entries();
  before[1].breakAfter = true;
  before[1].section = "end";
  const next = reorderEntries(before, ["b"], null);
  assert.equal(reorderError(before, next), null);
  assert.equal(next.at(-1), before[1]);
});
test("all wheel keys round trip with stable colors and OpenKey equivalents", () => {
  for (let n = 1; n <= 12; n++)
    for (const [letter, mode] of [
      ["A", "m"],
      ["B", "d"],
    ]) {
      const key = `${n}${letter}`;
      const standard = keyDisplay(key, "standard");
      assert.equal(keyDisplay(standard.label, "camelot").label, key);
      assert.equal(keyDisplay(key, "camelot").color, standard.color);
      const open = ((n + 4) % 12) + 1;
      assert.deepEqual(parseKey(`${open}${mode}`), parseKey(key));
      for (const shift of [-12, -1, 1, 12])
        assert.equal(
          keyDisplay(key, "camelot", shift).label,
          keyDisplay(standard.label, "camelot", shift).label,
        );
    }
});
test("enharmonics share a color and malformed or absent keys remain neutral", () => {
  assert.deepEqual(parseKey("Db"), parseKey("C#"));
  assert.equal(
    keyDisplay("Db", "standard").color,
    keyDisplay("C#", "camelot").color,
  );
  assert.equal(keyDisplay("C", "camelot").label, "8B");
  assert.equal(keyDisplay("Am", "camelot").label, "8A");
  for (const value of [null, "", "13A", "0d", "8AA", "H"])
    assert.equal(keyDisplay(value, "camelot").known, false);
});

test("new library insertions cannot move exact endpoint anchors", () => {
  const before = entries();
  before[0].anchor = { kind: "progress", value: "0" };
  before[4].anchor = { kind: "progress", value: "100" };
  const base = [
    ...before,
    { trackId: "new", locked: false, transitionLocked: false },
  ];
  assert.ok(reorderError(base, reorderEntries(base, ["new"], "a")));
  assert.ok(reorderError(base, reorderEntries(base, ["new"], null)));
  assert.equal(reorderError(base, reorderEntries(base, ["new"], "e")), null);
});

test("transition intervals use directed pitch-class distances", () => {
  const notes = [
    "C",
    "Db",
    "D",
    "Eb",
    "E",
    "F",
    "F#",
    "G",
    "Ab",
    "A",
    "Bb",
    "B",
  ];
  const labels = [
    "P1",
    "m2",
    "M2",
    "m3",
    "M3",
    "P4",
    "TT",
    "P5",
    "m6",
    "M6",
    "m7",
    "M7",
  ];
  notes.forEach((note, i) =>
    assert.equal(keyInterval("C", note).label, labels[i]),
  );
  assert.equal(keyInterval("G", "C").label, "P4");
  assert.equal(keyInterval("8B", "9B").label, "P5");
  assert.equal(keyInterval("Db", "C#").label, "P1");
  assert.equal(keyInterval(null, "C").label, "—");
});
