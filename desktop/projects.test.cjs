const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { ProjectFiles } = require("./projects.cjs");
const project = (name = "Test") => ({
  version: 2,
  name,
  draft: [],
  selectedIds: [],
});
async function setup(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "crate-projects-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const files = await new ProjectFiles(
    path.join(root, "Files"),
    path.join(root, "settings.json"),
  ).init();
  return { root, files };
}
test("Save creates unique project paths and database-specific bindings", async (t) => {
  const { files } = await setup(t);
  assert.deepEqual(await files.save(null, project(), { automatic: true }), {
    saved: false,
  });
  assert.deepEqual(await files.save("a", project(), { automatic: true }), {
    saved: false,
  });
  const a = await files.save("a", project());
  const b = await files.save("b", project());
  assert.notEqual(a.path, b.path);
  assert.equal(path.basename(a.path), "Test.craterelay.json");
  assert.equal((await files.save("a", project())).path, a.path);
});
test("Autosave updates the project and preserves the last good version", async (t) => {
  const { files } = await setup(t);
  const first = await files.save("a", project());
  await files.save("a", project("Changed"), { automatic: true });
  assert.equal(JSON.parse(await fs.readFile(first.path)).name, "Changed");
  const backups = await fs.readdir(path.join(files.root, "Recovery"));
  assert.equal(backups.length, 1);
  assert.equal(
    JSON.parse(await fs.readFile(path.join(files.root, "Recovery", backups[0])))
      .name,
    "Test",
  );
  const restored = await new ProjectFiles(files.root, files.settings).init();
  assert.equal(
    (await restored.save("a", project("Again"), { automatic: true })).path,
    first.path,
  );
});
test("A new set starts a separate autosave without changing the previous project", async (t) => {
  const { files } = await setup(t);
  const original = await files.save("a", project("Original"));
  await Promise.all([
    files.save("a", project("Last original edit"), { automatic: true }),
    files.unbind("a"),
  ]);
  const next = project("New set");
  assert.deepEqual(await files.save("a", next, { automatic: true }), {
    saved: false,
  });
  const created = await files.save("a", next, {
    automatic: true,
    createProject: true,
  });
  assert.notEqual(created.path, original.path);
  assert.equal(JSON.parse(await fs.readFile(created.path)).name, "New set");
  assert.equal(
    JSON.parse(await fs.readFile(original.path)).name,
    "Last original edit",
  );
  const restored = await new ProjectFiles(files.root, files.settings).init();
  assert.equal(
    (await restored.save("a", next, { automatic: true })).path,
    created.path,
  );
});
test("External edits are preserved until explicit Save As", async (t) => {
  const { files } = await setup(t);
  const saved = await files.save("a", project());
  await fs.writeFile(saved.path, JSON.stringify(project("External")));
  await assert.rejects(
    files.save("a", project("Local"), { automatic: true }),
    /changed outside/,
  );
  assert.equal(JSON.parse(await fs.readFile(saved.path)).name, "External");
  await files.save("a", project("Local"), { file: saved.path, saveAs: true });
  assert.equal(JSON.parse(await fs.readFile(saved.path)).name, "Local");
});
test("Nonprojects and symlinks cannot become save targets", async (t) => {
  const { root, files } = await setup(t);
  const source = path.join(root, "database.xml");
  await fs.writeFile(source, "<database/>");
  await assert.rejects(
    files.save("a", project(), { file: source, saveAs: true }),
  );
  assert.equal(await fs.readFile(source, "utf8"), "<database/>");
  const saved = await files.save("a", project());
  const link = path.join(root, "link.json");
  await fs.symlink(saved.path, link);
  await assert.rejects(
    files.save("a", project(), { file: link, saveAs: true }),
    /project file/,
  );
});
test("Open binds an existing project and concurrent saves keep order", async (t) => {
  const { files } = await setup(t);
  const saved = await files.save("a", project());
  await files.bind("b", saved.path);
  await Promise.all([
    files.save("b", project("First")),
    files.save("b", project("Last")),
  ]);
  assert.equal(JSON.parse(await fs.readFile(saved.path)).name, "Last");
});

test("Saved output obeys the same byte limit as Open", async (t) => {
  const { files } = await setup(t);
  const data = project();
  data.draft = Array.from({ length: 14000 }, (_, i) => ({
    trackId: String(i),
    locked: false,
    transitionLocked: false,
    anchor: { kind: "position", value: String(i + 1) },
    performanceKey: "C",
    transitionInfo: { tempoCost: 0, keyCost: 0, shiftCost: 0, actIndex: 0 },
  }));
  const saved = await files.save("a", data);
  assert((await fs.stat(saved.path)).size < 4 * 1024 * 1024);
  await files.save("a", data);
  const oversized = { ...project(), name: "x".repeat(4 * 1024 * 1024) };
  await assert.rejects(files.save("b", oversized), /exceeds/);
  assert.equal((await fs.readdir(path.join(files.root, "Projects"))).length, 1);
});
