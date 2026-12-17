import { useEffect, useMemo, useState } from "react";
import type { DragEvent, KeyboardEvent } from "react";
import { ChevronRight, Folder, ListMusic } from "lucide-react";
import type { Collection } from "./types";
import {
  buildFolderTree,
  buildListTree,
  filterSourceTree,
} from "./sourceTreeModel";
import type { SourceFolder, SourceNode } from "./sourceTreeModel";
import "./SourceTree.css";
export type SourceTreeProps = {
  collections: Collection[];
  folders: SourceFolder[];
  mode: "lists" | "folders";
  query: string;
  scope: string;
  onOpen: (scope: string) => void;
  onDragStart: (event: DragEvent<HTMLElement>, scope: string) => void;
};
export function SourceTree({
  collections,
  folders,
  mode,
  query,
  scope,
  onOpen,
  onDragStart,
}: SourceTreeProps) {
  const tree = useMemo(
    () =>
      mode === "lists" ? buildListTree(collections) : buildFolderTree(folders),
    [collections, folders, mode],
  );
  const shown = useMemo(() => filterSourceTree(tree, query), [tree, query]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  useEffect(() => {
    const open = new Set<string>();
    for (const root of tree) if (root.children.length) open.add(root.id);
    function ancestors(nodes: SourceNode[], parents: string[]): boolean {
      for (const node of nodes) {
        if (node.scope === scope) {
          for (const id of parents) open.add(id);
          return true;
        }
        if (ancestors(node.children, [...parents, node.id])) return true;
      }
      return false;
    }
    ancestors(tree, []);
    setExpanded((current) => new Set([...current, ...open]));
  }, [tree, scope]);
  function toggle(id: string) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function keyboard(
    event: KeyboardEvent<HTMLDivElement>,
    node: SourceNode,
    opened: boolean,
  ) {
    if (event.key === "ArrowRight" && node.children.length) {
      event.preventDefault();
      if (!opened) toggle(node.id);
      else
        event.currentTarget
          .querySelector<HTMLElement>(
            ':scope > [role="group"] > [role="treeitem"]',
          )
          ?.focus();
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      if (node.children.length && opened) toggle(node.id);
      else
        event.currentTarget.parentElement
          ?.closest<HTMLElement>('[role="treeitem"]')
          ?.focus();
    } else if (["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      const tree = event.currentTarget.closest('[role="tree"]');
      const items = [
        ...(tree?.querySelectorAll<HTMLElement>('[role="treeitem"]') || []),
      ];
      const index = items.indexOf(event.currentTarget);
      const next =
        event.key === "Home"
          ? 0
          : event.key === "End"
            ? items.length - 1
            : Math.max(
                0,
                Math.min(
                  items.length - 1,
                  index + (event.key === "ArrowDown" ? 1 : -1),
                ),
              );
      items[next]?.focus();
    } else if (event.key === "Enter" && event.target === event.currentTarget) {
      event.preventDefault();
      onOpen(node.scope);
    }
  }
  function row(node: SourceNode, level: number) {
    const opened = query.trim() !== "" || expanded.has(node.id);
    return (
      <div
        key={node.id}
        role="treeitem"
        aria-label={node.label}
        aria-level={level}
        aria-expanded={node.children.length ? opened : undefined}
        aria-selected={scope === node.scope}
        tabIndex={0}
        data-source-scope={node.scope}
        onKeyDown={(event) => {
          event.stopPropagation();
          keyboard(event, node, opened);
        }}
      >
        <div
          className={`source-tree-row ${scope === node.scope ? "active" : ""}`}
        >
          {node.children.length > 0 ? (
            <button
              className={`source-disclosure ${opened ? "expanded" : ""}`}
              aria-label={`${opened ? "Collapse" : "Expand"} ${node.label}`}
              onClick={() => toggle(node.id)}
            >
              <ChevronRight size={13} />
            </button>
          ) : (
            <span className="source-disclosure-space" />
          )}
          <button
            className={`source-item source-tree-label ${scope === node.scope ? "active" : ""}`}
            draggable
            title={
              node.scope.startsWith("list:")
                ? node.label
                : node.scope.slice(node.scope.indexOf(":") + 1)
            }
            onClick={() => onOpen(node.scope)}
            onDragStart={(event) => onDragStart(event, node.scope)}
          >
            {node.kind === "list" ? (
              <ListMusic size={14} />
            ) : (
              <Folder size={14} />
            )}
            <span>{node.label}</span>
            <small>{node.count.toLocaleString()}</small>
          </button>
        </div>
        {opened && node.children.length > 0 && (
          <div role="group" className="source-tree-children">
            {node.children.map((child) => row(child, level + 1))}
          </div>
        )}
      </div>
    );
  }
  return (
    <div
      className="source-tree"
      role="tree"
      aria-label={mode === "lists" ? "Playlist sources" : "Music folders"}
    >
      {shown.map((node) => row(node, 1))}
      {!shown.length && (
        <p className="side-empty">
          {query.trim()
            ? "No matching sources."
            : mode === "lists"
              ? "No lists imported yet."
              : "No music folders found."}
        </p>
      )}
    </div>
  );
}
