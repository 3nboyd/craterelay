const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
(async () => {
  const source = ts.transpileModule(
    fs.readFileSync("ui/src/sourceTreeModel.ts", "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText;
  const {
    canonicalGroup,
    groupTrackIds,
    buildListTree,
    buildFolderTree,
    filterSourceTree,
    folderContains,
  } = await import(
    "data:text/javascript;base64," + Buffer.from(source).toString("base64")
  );
  const collection = (id, name, group, trackIds) => ({
    id,
    name,
    group,
    trackIds,
    kind: "playlist",
  });
  const lists = [
    collection("1", "Warmup", ".", ["a"]),
    collection("2", "Late", "House.subfolders / Night", ["a", "b", "b"]),
    collection("3", "Peak", "House%%Night", ["b", "c"]),
    collection("4", "Chill", "House / Day", ["c", "d"]),
  ];
  assert.equal(canonicalGroup(". / House.subfolders / Night"), "House/Night");
  assert.equal(canonicalGroup("House%%Night"), "House/Night");
  assert.equal(
    canonicalGroup("Archive.subfolders.notes"),
    "Archive.subfolders.notes",
  );
  assert.deepEqual(groupTrackIds(lists, "House"), ["a", "b", "c", "d"]);
  const tree = buildListTree(lists);
  const house = tree.find((n) => n.label === "House");
  assert.equal(house.scope, "group:House");
  assert.equal(house.count, 4);
  const night = house.children.find((n) => n.label === "Night");
  assert.equal(night.count, 3);
  assert.equal(night.scope, "group:House/Night");
  assert.equal(night.children.length, 2);
  assert.equal(night.children.find((n) => n.label === "Late").count, 2);
  const filtered = filterSourceTree(tree, "Peak");
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].children.length, 1);
  assert.equal(filtered[0].children[0].children[0].scope, "list:3");
  assert.equal(tree.find((n) => n.label === "Warmup").kind, "list");

  const merged = [
    collection("parent", "House", "", ["own"]),
    collection("child", "Night", "House", ["child"]),
    { ...collection("folder", "House", "", []), kind: "folder" },
    { ...collection("empty", "Empty", "House\\Archive", []), kind: "folder" },
  ];
  const mergedTree = buildListTree(merged);
  assert.equal(mergedTree.length, 1);
  assert.equal(mergedTree[0].label, "House");
  assert.equal(mergedTree[0].scope, "list:parent");
  assert.equal(mergedTree[0].count, 1);
  assert.equal(
    mergedTree[0].children.find((n) => n.label === "Night").scope,
    "list:child",
  );
  assert.deepEqual(groupTrackIds(merged, "House"), ["own", "child"]);
  const empty = mergedTree[0].children.find((n) => n.label === "Archive")
    .children[0];
  assert.equal(empty.scope, "group:House/Archive/Empty");
  assert.equal(empty.count, 0);
  const aggregate = buildListTree([
    collection("p", "House", "", []),
    collection("c", "Night", "House", ["b"]),
  ]);
  assert.equal(aggregate.length, 1);
  assert.equal(aggregate[0].scope, "group:House");
  assert.equal(aggregate[0].count, 1);
  const folderOnly = buildListTree([
    { ...collection("f", "Empty", "", []), kind: "folder" },
  ]);
  assert.equal(folderOnly[0].scope, "group:Empty");
  assert.equal(folderOnly[0].kind, "folder");
  const duplicateTree = buildListTree([
    collection("dup1", "Same", "", ["a"]),
    collection("dup2", "Same", "", ["b"]),
  ]);
  assert.deepEqual(duplicateTree.map((n) => n.scope).sort(), [
    "list:dup1",
    "list:dup2",
  ]);
  const folderTree = buildFolderTree([
    { path: "/Volumes/USB", count: 8 },
    { path: "/Volumes/USB/House", count: 5 },
    { path: "/Volumes/USB/House/Deep", count: 2 },
    { path: "/Volumes/USB/Techno", count: 3 },
    { path: "/Volumes/USB", count: 8 },
    { path: "C:\\Music", count: 4 },
    { path: "C:\\Music\\House", count: 4 },
    { path: "Music/Local", count: 6 },
    { path: "//server/share/DJ", count: 7 },
  ]);
  const root = folderTree.find((n) => n.scope === "folder:/");
  assert.equal(root.count, 8);
  assert.equal(root.children[0].label, "Volumes");
  assert.equal(root.children[0].children[0].count, 8);
  assert.equal(folderTree.find((n) => n.scope === "folder:C:").count, 4);
  assert.equal(folderTree.find((n) => n.scope === "folder:Music").count, 6);
  assert.equal(folderTree.find((n) => n.scope === "folder://server").count, 7);
  assert(folderContains("/Volumes/USB/House", "/"));
  assert(folderContains("C:\\Music\\House", "C:/"));
  assert(!folderContains("/Music2", "/Music"));
  assert(folderContains("//server/share/DJ", "//server/share"));
  assert(!folderContains("//server/share/DJ", "/"));
  console.log(
    "Source tree checks passed: nested vendor groups, unique group counts, ancestor search, POSIX/Windows/UNC/relative folders, aggregate counts without double-counting.",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
