import type { Collection } from "./types";
export type SourceNode = {
  id: string;
  label: string;
  scope: string;
  kind: "group" | "folder" | "list";
  count: number;
  children: SourceNode[];
};
export type SourceFolder = { path: string; count: number };

/** Stable group protocol shared by browsing, filtering and list drops. */
export function canonicalGroup(group: string): string {
  return group
    .split(/[\\/]|%%/)
    .map((part) => part.trim().replace(/\.subfolders$/, ""))
    .filter((part) => part && part !== ".")
    .join("/");
}
export function groupTrackIds(
  collections: Collection[],
  group: string,
): string[] {
  const target = canonicalGroup(group);
  return [
    ...new Set(
      collections
        .filter((collection) => {
          const path = canonicalGroup(collection.group);
          const own = canonicalGroup(collection.group + "/" + collection.name);
          return (
            own === target || path === target || path.startsWith(target + "/")
          );
        })
        .flatMap((collection) => collection.trackIds),
    ),
  ];
}
export function canonicalFolderPath(path: string): string {
  const slashes = path.replaceAll("\\", "/");
  const prefix = slashes.startsWith("//")
    ? "//"
    : slashes.startsWith("/")
      ? "/"
      : "";
  const body = slashes
    .slice(prefix.length)
    .split("/")
    .filter((part) => part && part !== ".")
    .join("/");
  return prefix + body;
}
export function folderContains(folder: string, ancestor: string): boolean {
  const path = canonicalFolderPath(folder),
    root = canonicalFolderPath(ancestor);
  if (!root) return !path;
  return (
    path === root ||
    (root === "/"
      ? path.startsWith("/") && !path.startsWith("//")
      : path.startsWith(root + "/"))
  );
}
function sortTree(nodes: SourceNode[]): SourceNode[] {
  nodes.sort(
    (left, right) =>
      Number(left.kind === "list") - Number(right.kind === "list") ||
      left.label.localeCompare(right.label, undefined, {
        numeric: true,
        sensitivity: "base",
      }),
  );
  for (const node of nodes) sortTree(node.children);
  return nodes;
}
export function buildListTree(collections: Collection[]): SourceNode[] {
  const roots: SourceNode[] = [],
    nodes = new Map<string, SourceNode>();
  const owners = new Map<SourceNode, Collection[]>(),
    explicitFolders = new Set<SourceNode>(),
    seen = new Set<string>();
  function ensure(path: string): SourceNode | undefined {
    const parts = path.split("/").filter(Boolean);
    let children = roots,
      node: SourceNode | undefined;
    for (let index = 0; index < parts.length; index++) {
      const prefix = parts.slice(0, index + 1).join("/");
      node = nodes.get(prefix);
      if (!node) {
        node = {
          id: `group:${prefix}`,
          scope: `group:${prefix}`,
          label: parts[index],
          kind: "group",
          count: 0,
          children: [],
        };
        nodes.set(prefix, node);
        children.push(node);
      }
      children = node.children;
    }
    return node;
  }
  for (const collection of collections) {
    if (seen.has(collection.id)) continue;
    seen.add(collection.id);
    const path = canonicalGroup(collection.group + "/" + collection.name);
    const node = ensure(path);
    if (!node) continue;
    if (collection.kind === "folder") explicitFolders.add(node);
    else owners.set(node, [...(owners.get(node) || []), collection]);
  }
  function finish(node: SourceNode): Set<string> {
    const own = owners.get(node) || [];
    const members = new Set(own.flatMap((collection) => collection.trackIds));
    for (const child of node.children)
      for (const id of finish(child)) members.add(id);
    const preferred =
      own.find((collection) => collection.trackIds.length > 0) || own[0];
    if (
      preferred &&
      (preferred.trackIds.length > 0 ||
        (!node.children.length && !explicitFolders.has(node)))
    ) {
      node.scope = `list:${preferred.id}`;
      node.kind = "list";
      node.count = new Set(preferred.trackIds).size;
    } else {
      node.kind = explicitFolders.has(node) ? "folder" : "group";
      node.count = members.size;
    }
    return members;
  }
  for (const root of roots) finish(root);
  // Identically named playlists are separate sources even when their folder
  // paths match. Merge folder records, but retain every real playlist ID.
  for (const [node, own] of owners) {
    if (own.length < 2) continue;
    const chosen = node.scope.startsWith("list:") ? node.scope.slice(5) : null;
    const path = node.id.slice(6);
    const parentPath = path.includes("/")
      ? path.slice(0, path.lastIndexOf("/"))
      : "";
    const siblings = parentPath ? nodes.get(parentPath)!.children : roots;
    for (const collection of own) {
      if (collection.id === chosen) continue;
      siblings.push({
        id: `list:${collection.id}`,
        scope: `list:${collection.id}`,
        label: collection.name,
        kind: "list",
        count: new Set(collection.trackIds).size,
        children: [],
      });
    }
  }
  return sortTree(roots);
}

function folderParts(path: string): { label: string; path: string }[] {
  if (path.startsWith("//")) {
    const parts = path.slice(2).split("/").filter(Boolean);
    return parts.map((part, index) => ({
      label: index === 0 ? `//${part}` : part,
      path: "//" + parts.slice(0, index + 1).join("/"),
    }));
  }
  if (path.startsWith("/")) {
    const parts = path.slice(1).split("/").filter(Boolean);
    return [
      { label: "/", path: "/" },
      ...parts.map((part, index) => ({
        label: part,
        path: "/" + parts.slice(0, index + 1).join("/"),
      })),
    ];
  }
  const parts = path.split("/").filter(Boolean);
  return parts.map((part, index) => ({
    label: part,
    path: parts.slice(0, index + 1).join("/"),
  }));
}
export function buildFolderTree(folders: SourceFolder[]): SourceNode[] {
  const roots: SourceNode[] = [],
    nodes = new Map<string, SourceNode>(),
    explicit = new Map<string, number>();
  for (const folder of folders) {
    const path = canonicalFolderPath(folder.path);
    if (!path) continue;
    // Input includes aggregate ancestor counts. Never sum a parent with its
    // descendants or count a duplicated input record a second time.
    if (Number.isFinite(folder.count) && folder.count >= 0)
      explicit.set(path, Math.max(explicit.get(path) ?? 0, folder.count));
    let children = roots;
    for (const part of folderParts(path)) {
      let node = nodes.get(part.path);
      if (!node) {
        node = {
          id: `folder:${part.path}`,
          scope: `folder:${part.path}`,
          label: part.label,
          kind: "folder",
          count: 0,
          children: [],
        };
        nodes.set(part.path, node);
        children.push(node);
      }
      children = node.children;
    }
  }
  function total(node: SourceNode): number {
    const children = node.children.reduce(
      (sum, child) => sum + total(child),
      0,
    );
    node.count = explicit.get(node.scope.slice(7)) ?? children;
    return node.count;
  }
  for (const node of roots) total(node);
  return sortTree(roots);
}
export function filterSourceTree(
  nodes: SourceNode[],
  query: string,
): SourceNode[] {
  const search = query.trim().toLocaleLowerCase();
  if (!search) return nodes;
  return nodes.flatMap((node) => {
    if (
      node.label.toLocaleLowerCase().includes(search) ||
      node.scope.toLocaleLowerCase().includes(search)
    )
      return [node];
    const children = filterSourceTree(node.children, search);
    return children.length ? [{ ...node, children }] : [];
  });
}
