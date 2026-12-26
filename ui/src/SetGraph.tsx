import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Check,
  Flag,
  Link2,
  LockKeyhole,
  MoreHorizontal,
  Pause,
  Pin,
  Play,
  Trash2,
} from "lucide-react";
import { createPortal } from "react-dom";
import type { Anchor, Entry, Track } from "./types";
import { duration } from "./types";
import { Artwork } from "./Artwork";
import { Modal } from "./Modal";
import { SegmentedControl } from "./SegmentedControl";
import { KeyBadge } from "./KeyBadge";
import type { KeyNotation } from "./keys";
import { keyInterval } from "./keys";
import { canReorderEntries, reorderEntries, reorderError } from "./dragging";

export type SetBulkAction =
  | "remove"
  | "mustPlay"
  | "lock"
  | "unlock"
  | "section:start"
  | "section:middle"
  | "section:end"
  | "section:clear"
  | "anchor:clear";
type Props = {
  entries: Entry[];
  selectedSetIds: Set<string>;
  onSelectSet: (
    id: string,
    modifiers: { toggle: boolean; range: boolean },
  ) => void;
  onReorder: (ids: string[], beforeId: string | null) => boolean;
  onBulkAction: (ids: string[], action: SetBulkAction) => void;
  byId: Map<string, Track>;
  elapsed: number[];
  playFraction: number;
  keyNotation: KeyNotation;
  onToggleKeyNotation: () => void;
  showArtwork: boolean;
  playingId: string | null;
  onPreview: (track: Track) => void;
  onInspect: (track: Track) => void;
  onChangeEntry: (id: string, value: Partial<Entry>) => void;
  onMove: (from: number, to: number) => void;
  onRemove: (id: string) => void;
  onDrop: (event: React.DragEvent, index?: number) => void;
  must: Set<string>;
  onMust: (id: string) => void;
  notify: (message: string) => void;
};
export function SetGraph({
  entries,
  selectedSetIds,
  onSelectSet,
  onReorder,
  onBulkAction,
  byId,
  elapsed,
  playFraction,
  keyNotation,
  onToggleKeyNotation,
  showArtwork,
  playingId,
  onPreview,
  onInspect,
  onChangeEntry,
  onMove,
  onRemove,
  onDrop,
  must,
  onMust,
  notify,
}: Props) {
  const [editor, setEditor] = useState<{
    id: string;
    kind: Anchor["kind"];
    value: string;
  } | null>(null);
  const [menu, setMenu] = useState<{
    id: string;
    x: number;
    y: number;
    anchors: boolean;
    ids?: string[];
  } | null>(null);
  const [preview, setPreview] = useState<Entry[] | null>(null);
  const [dragIds, setDragIds] = useState<string[]>([]);
  const dragRef = useRef<{
    ids: string[];
    source: Entry[];
    beforeId: string | null;
    valid: boolean;
    error: string | null;
  } | null>(null);
  const suppressClickUntil = useRef(0);
  const displayEntries = preview || entries;
  const menuIds = menu?.ids || (menu ? [menu.id] : []);
  const multiMenu = menuIds.length > 1;
  function cancelDrag() {
    dragRef.current = null;
    setPreview(null);
    setDragIds([]);
    suppressClickUntil.current = Date.now() + 150;
  }
  useEffect(() => {
    const cancel = (event: KeyboardEvent) => {
      if (event.key === "Escape" && dragRef.current) {
        event.preventDefault();
        cancelDrag();
      }
    };
    document.addEventListener("keydown", cancel);
    return () => document.removeEventListener("keydown", cancel);
  }, []);
  useEffect(() => {
    if (dragRef.current && dragRef.current.source !== entries) cancelDrag();
  }, [entries]);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const activeIndex = entries.findIndex((entry) => entry.trackId === menu?.id);
  const activeEntry = entries[activeIndex];
  const activeTrack = activeEntry && byId.get(activeEntry.trackId);
  useEffect(() => {
    if (!menu) return;
    const closeOutside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !menuRef.current?.contains(event.target) &&
        !triggerRef.current?.contains(event.target)
      )
        setMenu(null);
    };
    const closeEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setMenu(null);
        triggerRef.current?.focus();
      }
    };
    const closeResize = () => setMenu(null);
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeEscape);
    window.addEventListener("resize", closeResize);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeEscape);
      window.removeEventListener("resize", closeResize);
    };
  }, [menu?.id]);
  useLayoutEffect(() => {
    if (!menuRef.current || !menu) return;
    const bounds = menuRef.current.getBoundingClientRect();
    menuRef.current.style.left = `${Math.max(8, Math.min(menu.x, window.innerWidth - bounds.width - 8))}px`;
    menuRef.current.style.top = `${Math.max(8, Math.min(menu.y, window.innerHeight - bounds.height - 8))}px`;
    menuRef.current.querySelector<HTMLButtonElement>("button")?.focus();
  }, [menu?.id, menu?.anchors, menu?.x, menu?.y, menuIds.length]);
  function openEditor(entry: Entry, index: number) {
    setMenu(null);
    setEditor({
      id: entry.trackId,
      kind: entry.anchor?.kind || "position",
      value: entry.anchor?.value || String(index + 1),
    });
  }
  function apply() {
    if (!editor) return;
    const index = entries.findIndex((entry) => entry.trackId === editor.id);
    const value = editor.value.trim();
    const valid =
      editor.kind === "position"
        ? Number(value) === index + 1
        : editor.kind === "progress"
          ? value !== "" && Number(value) >= 0 && Number(value) <= 100
          : /^\d+:[0-5]\d$/.test(value);
    if (!valid) {
      notify("Enter a valid elapsed time, percentage, or current slot.");
      return;
    }
    const previous = entries.find(
      (entry) => entry.trackId === editor.id,
    )?.anchor;
    const tolerance =
      editor.kind === "elapsed" && previous?.kind === "elapsed"
        ? previous.toleranceSeconds
        : undefined;
    onChangeEntry(editor.id, {
      anchor: {
        kind: editor.kind,
        value,
        ...(tolerance !== undefined ? { toleranceSeconds: tolerance } : {}),
      },
    });
    setEditor(null);
  }
  function anchorLabel(anchor: Anchor) {
    if (anchor.kind === "position") return `Slot ${anchor.value}`;
    if (anchor.kind === "elapsed") return `${anchor.value} into set`;
    return Number(anchor.value) === 0
      ? "First song"
      : Number(anchor.value) === 100
        ? "Last song"
        : `${anchor.value}%`;
  }
  function action(callback: () => void) {
    callback();
    setMenu(null);
  }
  const bpms = entries
    .map((entry) => byId.get(entry.trackId)?.bpm)
    .filter(
      (bpm): bpm is number => typeof bpm === "number" && Number.isFinite(bpm),
    );
  const low = Math.min(...bpms, 100),
    high = Math.max(...bpms, 140);
  const cardWidth = 220;
  let nextX = 18,
    act = 1;
  const nodes = displayEntries.map((entry, index) => {
    const track = byId.get(entry.trackId);
    const node = {
      entry,
      track,
      index,
      act,
      x: nextX,
      y: track?.bpm ? 8 + ((high - track.bpm) / (high - low || 1)) * 6 : 14,
    };
    nextX += cardWidth + (entry.breakAfter ? 104 : 30);
    if (entry.breakAfter && index < displayEntries.length - 1) act++;
    return node;
  });
  const width = Math.max(760, nextX);
  const nodesById = new Map(nodes.map((node) => [node.entry.trackId, node]));
  // Keep source DOM nodes stable during native drag; only their positions move.
  const renderedNodes = entries.map((entry) => nodesById.get(entry.trackId)!);
  const previewElapsed = new Map<string, number>();
  let running = 0;
  for (const entry of displayEntries) {
    previewElapsed.set(entry.trackId, running);
    running += (byId.get(entry.trackId)?.duration ?? 0) * playFraction;
  }
  function previewDrag(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    const drag = dragRef.current;
    if (!drag) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const pointer =
      event.clientX - bounds.left + event.currentTarget.scrollLeft;
    // Hit testing uses the original slots so animated preview cards cannot
    // move the drop threshold back underneath a stationary pointer.
    let sourceX = 18;
    const stationary = entries
      .map((entry) => {
        const node = { entry, x: sourceX };
        sourceX += cardWidth + (entry.breakAfter ? 104 : 30);
        return node;
      })
      .filter((node) => !drag.ids.includes(node.entry.trackId));
    const beforeId =
      stationary.find((node) => pointer < node.x + cardWidth / 2)?.entry
        .trackId ?? null;
    const next = reorderEntries(entries, drag.ids, beforeId);
    const error = reorderError(entries, next);
    dragRef.current = { ...drag, beforeId, valid: error === null, error };
    event.dataTransfer.dropEffect = error ? "none" : "move";
    setPreview(error ? null : next);
    // Scroll toward tracks just beyond the visible graph edge.
    if (event.clientX > bounds.right - 34) event.currentTarget.scrollLeft += 18;
    else if (event.clientX < bounds.left + 34)
      event.currentTarget.scrollLeft -= 18;
  }
  function dropGraph(event: React.DragEvent, index?: number) {
    event.preventDefault();
    event.stopPropagation();
    const drag = dragRef.current;
    if (drag) {
      if (
        drag.valid &&
        canReorderEntries(
          entries,
          reorderEntries(entries, drag.ids, drag.beforeId),
        )
      )
        onReorder(drag.ids, drag.beforeId);
      else if (drag.error) notify(drag.error);
      cancelDrag();
      return;
    }
    if (event.dataTransfer.types.includes("application/x-crate-set-tracks"))
      return;
    onDrop(event, index);
  }
  return (
    <div className="graph-workspace">
      <div
        className="graph-scroll"
        onDragOver={previewDrag}
        onDrop={(event) => dropGraph(event)}
      >
        <div className={`set-graph ${dragIds.length ? "drag-preview" : ""}`} style={{ width }}>
          <svg
            className="graph-lines"
            width={width}
            height="200"
            aria-label="Track running order"
          >
            {nodes.slice(0, -1).map((node, index) => {
              if (node.entry.breakAfter) return null;
              const next = nodes[index + 1];
              const interval = keyInterval(
                node.entry.performanceKey || node.track?.key,
                next.entry.performanceKey || next.track?.key,
              );
              const intervalX = (node.x + cardWidth + next.x) / 2;
              const intervalY = (node.y + next.y) / 2 + 83;
              return (
                <g key={node.entry.trackId}>
                  <path
                    d={`M ${node.x + cardWidth} ${node.y + 83} C ${node.x + cardWidth + 15} ${node.y + 83}, ${next.x - 15} ${next.y + 83}, ${next.x} ${next.y + 83}`}
                    fill="none"
                    stroke={node.entry.transitionLocked ? "#caf574" : "#536858"}
                    strokeWidth={node.entry.transitionLocked ? 3 : 2}
                  />
                  <g
                    className="transition-interval"
                    data-interval={interval.label}
                    role="img"
                    aria-label={interval.description}
                    pointerEvents="auto"
                  >
                    <title>{interval.description}</title>
                    <rect
                      x={intervalX - 14}
                      y={intervalY - 9}
                      width="28"
                      height="18"
                      rx="5"
                      fill="#18231f"
                      stroke="#536449"
                    />
                    <text
                      x={intervalX}
                      y={intervalY + 3}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="500"
                      fill="#c5d6b8"
                      pointerEvents="none"
                    >
                      {interval.label}
                    </text>
                  </g>
                </g>
              );
            })}
          </svg>
          {!entries.length && (
            <div className="empty-graph">
              <h3>Add songs to display them here</h3>
            </div>
          )}
          {renderedNodes.map(({ entry, track, index, x, y, act: actNumber }) =>
            !track ? null : (
              <article
                className={`graph-card ${entry.anchor ? "anchored" : ""} ${selectedSetIds.has(entry.trackId) ? "set-selected" : ""} ${dragIds.includes(entry.trackId) ? "dragging" : ""}`}
                key={entry.trackId}
                data-track-id={entry.trackId}
                data-section={entry.section}
                data-act={actNumber}
                data-selected={selectedSetIds.has(entry.trackId)}
                data-preview-index={index}
                style={{ left: x, top: y, width: cardWidth }}
                draggable={!entry.locked && entry.anchor?.kind !== "position"}
                onDragStart={(event) => {
                  event.stopPropagation();
                  setMenu(null);
                  const ids = selectedSetIds.has(entry.trackId)
                    ? entries
                        .filter((item) => selectedSetIds.has(item.trackId))
                        .map((item) => item.trackId)
                    : [entry.trackId];
                  if (!selectedSetIds.has(entry.trackId))
                    onSelectSet(entry.trackId, { toggle: false, range: false });
                  dragRef.current = {
                    ids,
                    source: entries,
                    beforeId: entry.trackId,
                    valid: true,
                    error: null,
                  };
                  setDragIds(ids);
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData(
                    "application/x-crate-set-tracks",
                    JSON.stringify(ids),
                  );
                  event.dataTransfer.setData(
                    "application/x-crate-track",
                    entry.trackId,
                  );
                }}
                onDragEnd={cancelDrag}
                onDrop={(event) =>
                  dropGraph(
                    event,
                    entries.findIndex((item) => item.trackId === entry.trackId),
                  )
                }
                onClick={(event) => {
                  if (
                    Date.now() < suppressClickUntil.current ||
                    (event.target as Element).closest("button,input,select")
                  )
                    return;
                  onSelectSet(entry.trackId, {
                    toggle: event.metaKey || event.ctrlKey,
                    range: event.shiftKey,
                  });
                }}
                onContextMenu={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  const ids = selectedSetIds.has(entry.trackId)
                    ? entries
                        .filter((item) => selectedSetIds.has(item.trackId))
                        .map((item) => item.trackId)
                    : [entry.trackId];
                  if (!selectedSetIds.has(entry.trackId))
                    onSelectSet(entry.trackId, { toggle: false, range: false });
                  triggerRef.current =
                    event.currentTarget.querySelector<HTMLButtonElement>(
                      ".track-options-trigger",
                    );
                  setMenu({
                    id: entry.trackId,
                    x: event.clientX,
                    y: event.clientY,
                    anchors: false,
                    ids,
                  });
                }}
                tabIndex={0}
                aria-label={`Set position ${index + 1}: ${track.title}`}
                onKeyDown={(event) => {
                  if (
                    (event.key === " " || event.key === "Enter") &&
                    event.target === event.currentTarget
                  ) {
                    event.preventDefault();
                    onSelectSet(entry.trackId, {
                      toggle:
                        event.metaKey || event.ctrlKey || event.key === " ",
                      range: event.shiftKey,
                    });
                    return;
                  }
                  if (
                    event.altKey &&
                    ["ArrowLeft", "ArrowRight"].includes(event.key)
                  ) {
                    event.preventDefault();
                    onMove(index, index + (event.key === "ArrowLeft" ? -1 : 1));
                  }
                }}
              >
                <div className="graph-card-top">
                  <span className="graph-slot">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span
                    className="graph-time"
                    title="Estimated start at your mixing pace"
                  >
                    ≈{" "}
                    {duration(
                      preview
                        ? (previewElapsed.get(entry.trackId) ?? 0)
                        : elapsed[index],
                    )}
                  </span>
                  {entry.transitionInfo?.fitScore !== undefined && (
                    <span
                      className="graph-fit"
                      title="Harmony Fit out of 100"
                      aria-label={entry.transitionInfo.fitScore === null
                        ? "Harmony Fit unavailable"
                        : `Harmony Fit ${entry.transitionInfo.fitScore} out of 100`}
                    >
                      {entry.transitionInfo.fitScore ?? "—"} fit
                    </span>
                  )}
                  <button
                    className="icon graph-remove"
                    aria-label={`Remove ${track.title} from set`}
                    title="Remove from set"
                    onClick={(event) => {
                      event.stopPropagation();
                      onRemove(entry.trackId);
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                  <button
                    className="icon track-options-trigger"
                    aria-label={`More options for ${track.title}`}
                    aria-haspopup="menu"
                    aria-expanded={menu?.id === entry.trackId}
                    onClick={(event) => {
                      const bounds =
                        event.currentTarget.getBoundingClientRect();
                      triggerRef.current = event.currentTarget;
                      setMenu(
                        menu?.id === entry.trackId
                          ? null
                          : {
                              id: entry.trackId,
                              x: bounds.right - 258,
                              y: bounds.bottom + 5,
                              anchors: false,
                            },
                      );
                    }}
                  >
                    <MoreHorizontal size={18} />
                  </button>
                </div>
                <div className="graph-song">
                  {showArtwork && <Artwork track={track} />}
                  <button
                    className="graph-name"
                    onClick={(event) => {
                      if (event.metaKey || event.ctrlKey || event.shiftKey)
                        onSelectSet(entry.trackId, {
                          toggle: event.metaKey || event.ctrlKey,
                          range: event.shiftKey,
                        });
                      else onInspect(track);
                    }}
                  >
                    <strong>{track.title}</strong>
                    <span>{track.artist || "Unknown artist"}</span>
                  </button>
                </div>
                <div className="graph-metadata">
                  <strong>
                    {track.bpm ? Number(track.bpm.toFixed(1)) : "—"}
                    <small>BPM</small>
                  </strong>
                  <KeyBadge
                    className="graph-key"
                    value={entry.semitones ? entry.performanceKey : track.key}
                    notation={keyNotation}
                    onToggle={onToggleKeyNotation}
                  />
                  {Boolean(entry.semitones) && (
                    <span className="key-shift">
                      {entry.semitones! > 0 ? "+" : ""}
                      {entry.semitones} st
                    </span>
                  )}
                  <button
                    className="track-play"
                    aria-label={`Preview set track ${track.title}`}
                    onClick={() => onPreview(track)}
                  >
                    {playingId === track.id ? (
                      <Pause size={15} fill="currentColor" />
                    ) : (
                      <Play size={15} fill="currentColor" />
                    )}
                  </button>
                </div>
                {(entry.anchor ||
                  entry.locked ||
                  entry.transitionLocked ||
                  entry.section ||
                  must.has(entry.trackId)) && (
                  <div className="graph-badges">
                    {entry.anchor && (
                      <button
                        className="anchor-badge"
                        aria-label={`Edit anchor for ${track.title}`}
                        onClick={() => openEditor(entry, index)}
                      >
                        <Pin size={10} />
                        {anchorLabel(entry.anchor)}
                      </button>
                    )}
                    {entry.locked && (
                      <span title="Position locked">
                        <LockKeyhole size={10} />
                      </span>
                    )}
                    {entry.transitionLocked && (
                      <span title="Next pair locked">
                        <Link2 size={10} />
                      </span>
                    )}
                    {must.has(entry.trackId) && (
                      <span title="Priority track">
                        <Flag size={10} />
                      </span>
                    )}
                    {entry.section && (
                      <span className="section-badge">
                        {entry.section[0].toUpperCase() +
                          entry.section.slice(1)}
                      </span>
                    )}
                  </div>
                )}
              </article>
            ),
          )}
          {nodes
            .filter((node) => node.entry.breakAfter)
            .map((node) => (
              <div
                className="act-divider"
                key={`break-${node.entry.trackId}`}
                style={{ left: node.x + cardWidth + 13 }}
                role="separator"
                aria-label={`Act break after ${node.track?.title}`}
              >
                <span>Stop / echo out</span>
                <strong>
                  {node.index < entries.length - 1
                    ? `Act ${node.act + 1}`
                    : "End of act"}
                </strong>
                <small>Performance cue</small>
              </div>
            ))}
        </div>
      </div>
      {menu &&
        activeEntry &&
        activeTrack &&
        createPortal(
          <div
            ref={menuRef}
            className="track-menu"
            role="menu"
            aria-label={
              multiMenu
                ? `Options for ${menuIds.length} selected tracks`
                : `Options for ${activeTrack.title}`
            }
            style={{ position: "fixed", left: menu.x, top: menu.y }}
            onKeyDown={(event) => {
              const items = Array.from(
                event.currentTarget.querySelectorAll<HTMLButtonElement>(
                  'button[role^="menuitem"]:not(:disabled)',
                ),
              );
              const current = items.indexOf(
                document.activeElement as HTMLButtonElement,
              );
              let next = current;
              if (event.key === "ArrowDown")
                next = (current + 1) % items.length;
              else if (event.key === "ArrowUp")
                next = (current - 1 + items.length) % items.length;
              else if (event.key === "Home") next = 0;
              else if (event.key === "End") next = items.length - 1;
              else if (event.key === "Tab") {
                setMenu(null);
                return;
              } else return;
              event.preventDefault();
              items[next]?.focus();
            }}
          >
            {multiMenu ? (
              <>
                <div className="track-menu-title">
                  {menuIds.length} selected songs
                </div>
                <div
                  className="menu-placement"
                  role="group"
                  aria-label="Prefer section"
                >
                  <span>Prefer section</span>
                  {(["start", "middle", "end"] as const).map((section) => (
                    <button
                      key={section}
                      role="menuitem"
                      onClick={() =>
                        action(() =>
                          onBulkAction(menuIds, `section:${section}`),
                        )
                      }
                    >
                      {section[0].toUpperCase() + section.slice(1)}
                    </button>
                  ))}
                </div>
                <button
                  role="menuitem"
                  onClick={() =>
                    action(() => onBulkAction(menuIds, "section:clear"))
                  }
                >
                  Clear sections
                </button>
                <button
                  role="menuitem"
                  onClick={() =>
                    action(() => onBulkAction(menuIds, "mustPlay"))
                  }
                >
                  Mark selected as priority
                </button>
                <button
                  role="menuitem"
                  onClick={() => action(() => onBulkAction(menuIds, "lock"))}
                >
                  Lock selected positions
                </button>
                <button
                  role="menuitem"
                  onClick={() => action(() => onBulkAction(menuIds, "unlock"))}
                >
                  Unlock selected positions
                </button>
                <button
                  role="menuitem"
                  onClick={() =>
                    action(() => onBulkAction(menuIds, "anchor:clear"))
                  }
                >
                  Clear anchors
                </button>
                <button
                  className="menu-remove"
                  role="menuitem"
                  onClick={() => action(() => onBulkAction(menuIds, "remove"))}
                >
                  Remove selected from set
                </button>
              </>
            ) : (
              <>
                <div className="track-menu-title">{activeTrack.title}</div>
                <button
                  role="menuitem"
                  aria-label="Anchors"
                  aria-expanded={menu.anchors}
                  onClick={() => setMenu({ ...menu, anchors: !menu.anchors })}
                >
                  Anchors <span>›</span>
                </button>
                {menu.anchors && (
                  <div
                    className="anchor-submenu"
                    role="group"
                    aria-label="Anchors"
                  >
                    <button
                      role="menuitem"
                      onClick={() =>
                        action(() =>
                          onChangeEntry(activeEntry.trackId, {
                            anchor: { kind: "progress", value: "0" },
                          }),
                        )
                      }
                    >
                      First song
                    </button>
                    <button
                      role="menuitem"
                      onClick={() =>
                        action(() =>
                          onChangeEntry(activeEntry.trackId, {
                            anchor: { kind: "progress", value: "100" },
                          }),
                        )
                      }
                    >
                      Last song
                    </button>
                    <button
                      role="menuitem"
                      onClick={() =>
                        action(() =>
                          onChangeEntry(activeEntry.trackId, {
                            anchor: {
                              kind: "position",
                              value: String(activeIndex + 1),
                            },
                          }),
                        )
                      }
                    >
                      Pin here
                    </button>
                    <button
                      role="menuitem"
                      onClick={() => openEditor(activeEntry, activeIndex)}
                    >
                      Choose position or time…
                    </button>
                    <button
                      role="menuitem"
                      disabled={!activeEntry.anchor}
                      onClick={() =>
                        action(() =>
                          onChangeEntry(activeEntry.trackId, {
                            anchor: undefined,
                          }),
                        )
                      }
                    >
                      Clear anchor
                    </button>
                  </div>
                )}
                <div
                  className="menu-placement"
                  role="group"
                  aria-label="Prefer section"
                >
                  <span>Prefer section</span>
                  {(["start", "middle", "end"] as const).map((section) => (
                    <button
                      role="menuitemcheckbox"
                      key={section}
                      aria-checked={activeEntry.section === section}
                      onClick={() =>
                        action(() =>
                          onChangeEntry(activeEntry.trackId, { section }),
                        )
                      }
                    >
                      {section[0].toUpperCase() + section.slice(1)}
                      {activeEntry.section === section && <Check size={12} />}
                    </button>
                  ))}
                  {activeEntry.section && (
                    <button
                      role="menuitem"
                      onClick={() =>
                        action(() =>
                          onChangeEntry(activeEntry.trackId, {
                            section: undefined,
                          }),
                        )
                      }
                    >
                      Clear section
                    </button>
                  )}
                </div>
                <button
                  role="menuitemcheckbox"
                  aria-checked={must.has(activeEntry.trackId)}
                  onClick={() => action(() => onMust(activeEntry.trackId))}
                >
                  {must.has(activeEntry.trackId) ? "Remove priority" : "Make priority track"}{" "}
                  {must.has(activeEntry.trackId) && <Check size={13} />}
                </button>
                <button
                  role="menuitemcheckbox"
                  aria-checked={activeEntry.locked}
                  onClick={() =>
                    action(() =>
                      onChangeEntry(activeEntry.trackId, {
                        locked: !activeEntry.locked,
                      }),
                    )
                  }
                >
                  {activeEntry.locked ? "Unlock position" : "Lock position"}
                </button>
                {activeIndex < entries.length - 1 && (
                  <button
                    role="menuitemcheckbox"
                    aria-checked={activeEntry.transitionLocked}
                    onClick={() => {
                      if (
                        activeEntry.breakAfter &&
                        !activeEntry.transitionLocked
                      ) {
                        notify(
                          "Remove the act break before locking a pair across it.",
                        );
                        return;
                      }
                      action(() =>
                        onChangeEntry(activeEntry.trackId, {
                          transitionLocked: !activeEntry.transitionLocked,
                        }),
                      );
                    }}
                  >
                    {activeEntry.transitionLocked
                      ? "Unlock next pair"
                      : "Lock next pair"}
                  </button>
                )}
                <button
                  role="menuitem"
                  onClick={() => {
                    if (
                      activeEntry.transitionLocked &&
                      !activeEntry.breakAfter
                    ) {
                      notify(
                        "Unlock the next pair before adding an act break.",
                      );
                      return;
                    }
                    action(() =>
                      onChangeEntry(activeEntry.trackId, {
                        breakAfter: !activeEntry.breakAfter,
                      }),
                    );
                  }}
                >
                  {activeEntry.breakAfter
                    ? "Remove act break"
                    : "Add act break after song"}
                </button>
                <div className="menu-moves">
                  <button
                    role="menuitem"
                    disabled={activeIndex === 0}
                    onClick={() =>
                      action(() => onMove(activeIndex, activeIndex - 1))
                    }
                  >
                    Move left
                  </button>
                  <button
                    role="menuitem"
                    disabled={activeIndex === entries.length - 1}
                    onClick={() =>
                      action(() => onMove(activeIndex, activeIndex + 1))
                    }
                  >
                    Move right
                  </button>
                </div>
                <button
                  className="menu-remove"
                  role="menuitem"
                  onClick={() => action(() => onRemove(activeEntry.trackId))}
                >
                  Remove from set
                </button>
              </>
            )}
          </div>,
          document.body,
        )}
      {editor && entries.some((entry) => entry.trackId === editor.id) && (
        <Modal
          title={`Anchor · ${byId.get(editor.id)?.title}`}
          onClose={() => setEditor(null)}
        >
          <form
            className="anchor-dialog"
            onSubmit={(event) => {
              event.preventDefault();
              apply();
            }}
          >
            <label>
              Anchor at
              <SegmentedControl<Anchor["kind"]>
                label="Anchor type"
                value={editor.kind}
                options={[
                  { value: "position", label: "This slot" },
                  { value: "elapsed", label: "Elapsed time" },
                  { value: "progress", label: "Set progress (%)" },
                ]}
                onChange={(kind) => {
                  const index = entries.findIndex(
                    (entry) => entry.trackId === editor.id,
                  );
                  setEditor({
                    ...editor,
                    kind,
                    value:
                      kind === "position"
                        ? String(index + 1)
                        : kind === "elapsed"
                          ? duration(elapsed[index])
                          : "50",
                  });
                }}
              />
            </label>
            <label>
              {editor.kind === "position"
                ? "Slot"
                : editor.kind === "progress"
                  ? "Percent"
                  : "Time"}
              <input
                aria-label="Anchor value"
                value={editor.value}
                readOnly={editor.kind === "position"}
                onChange={(event) =>
                  setEditor({ ...editor, value: event.target.value })
                }
                placeholder={editor.kind === "progress" ? "50" : "30:00"}
              />
            </label>
            <button className="button primary" type="submit">
              <Check size={15} />
              Apply
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}
