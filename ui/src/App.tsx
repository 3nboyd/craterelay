import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  Clock3,
  Download,
  FileJson,
  Folder,
  FolderOpen,
  HelpCircle,
  Layers3,
  Library,
  ListMusic,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Undo2,
  X,
  Pin,
} from "lucide-react";
import { usePreview } from "./usePreview";
import { PreviewBar } from "./PreviewBar";
import { SetGraph } from "./SetGraph";
import { SetOutline } from "./SetOutline";
import type { SetBulkAction } from "./SetGraph";
import { reorderEntries, reorderError } from "./dragging";
import { LibraryPane } from "./LibraryPane";
import { SelectionMenu } from "./SelectionMenu";
import type { SelectionAction } from "./SelectionMenu";
import type { MouseEvent as ReactMouseEvent } from "react";
import { SettingsPage } from "./SettingsPage";
import { clearArtworkCache } from "./Artwork";
import { Modal } from "./Modal";
import { ImportDialog } from "./ImportDialog";
import { TrackDialog } from "./TrackDialog";
import { demoTracks, demoLists } from "./demo";
import { duration, emptyWorkspace, defaultPreferences } from "./types";
import type {
  Preferences,
  Entry,
  Library as LibraryData,
  Track,
  Workspace,
} from "./types";
const err = (e: unknown) => (e instanceof Error ? e.message : String(e));
const leaf = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() || p;
export function App() {
  const [preferences, setPreferences] =
    useState<Preferences>(defaultPreferences);
  const [view, setView] = useState<"workspace" | "settings">("workspace");
  const player = usePreview(preferences.previewStart);
  const [library, setLibrary] = useState<LibraryData>({
    tracks: [],
    collections: [],
    workspace: null,
    report: null,
    engine: { implemented: false, version: null },
  });
  const [workspace, setWorkspace] = useState<Workspace>(emptyWorkspace),
    [ready, setReady] = useState(false),
    [demo, setDemo] = useState(false),
    [saveState, setSaveState] = useState("Opening…");
  const [modal, setModal] = useState<
      "import" | "export" | "report" | "help" | null
    >(null),
    [inspect, setInspect] = useState<Track | null>(null);
  const [scope, setScope] = useState("all"),
    [sourceTab, setSourceTab] = useState<"lists" | "folders">("lists"),
    [sourceSearch, setSourceSearch] = useState(""),
    [query, setQuery] = useState(""),
    [limit, setLimit] = useState(80),
    [sort, setSort] = useState("source"),
    [metadataFilter, setMetadataFilter] = useState("all");
  const [sideScope, setSideScope] = useState("all"),
    [sideQuery, setSideQuery] = useState(""),
    [sideSort, setSideSort] = useState("source"),
    [sideFilter, setSideFilter] = useState("all"),
    [sideLimit, setSideLimit] = useState(80);
  const [setSelection, setSetSelection] = useState<Set<string>>(new Set());
  const selectionAnchor = useRef<string | null>(null),
    setSelectionAnchor = useRef<string | null>(null);
  const [libraryMenu, setLibraryMenu] = useState<{
    ids: string[];
    x: number;
    y: number;
  } | null>(null);
  const [toast, setToast] = useState(""),
    [busy, setBusy] = useState(false);
  const [generating, setGenerating] = useState(false);
  const workspaceRef = useRef(workspace);
  workspaceRef.current = workspace;
  const preferenceQueue = useRef(Promise.resolve());
  const preferenceRevision = useRef(0);
  const playFraction = workspace.brief.playFraction ?? preferences.playFraction;
  const scoring = workspace.brief.scoring ?? preferences.scoring;
  const [history, setHistory] = useState<Workspace[]>([]),
    [exportFormat, setExportFormat] = useState("txt");
  const saveQueue = useRef(Promise.resolve()),
    currentSave = useRef(0);
  const tracks = library.tracks;
  const byId = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks]);
  const selected = useMemo(
    () => new Set(workspace.selectedIds),
    [workspace.selectedIds],
  );
  const must = useMemo(() => new Set(workspace.mustPlay), [workspace.mustPlay]);
  const banned = useMemo(() => new Set(workspace.banned), [workspace.banned]);
  const draftIds = useMemo(
    () => new Set(workspace.draft.map((e) => e.trackId)),
    [workspace.draft],
  );
  function notify(message: string) {
    setToast(message);
  }
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 5500);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    let canceled = false;
    if (!window.crate) {
      setSaveState("Browser preview");
      setReady(true);
      return;
    }
    window.crate
      .load()
      .then((data) => {
        if (!canceled) {
          setLibrary(data);
          setPreferences({
            ...defaultPreferences,
            ...data.preferences,
            scoring: {
              ...defaultPreferences.scoring,
              ...data.preferences?.scoring,
            },
          });
          setExportFormat(data.preferences?.defaultExport || "txt");
          setWorkspace(
            data.workspace ||
              emptyWorkspace({ ...defaultPreferences, ...data.preferences }),
          );
          setSaveState("Saved locally");
          setReady(true);
        }
      })
      .catch((e) => {
        if (!canceled) {
          notify(err(e));
          setSaveState("Core unavailable");
          setReady(true);
        }
      });
    return () => {
      canceled = true;
    };
  }, []);
  useEffect(() => {
    if (!ready || !window.crate || demo) return;
    const serial = ++currentSave.current;
    setSaveState("Saving…");
    saveQueue.current = saveQueue.current
      .catch(() => {})
      .then(async () => {
        try {
          await window.crate!.save(workspace);
          if (serial === currentSave.current) setSaveState("Saved locally");
        } catch (e) {
          setSaveState("Could not save");
          notify(err(e));
        }
      });
  }, [workspace, ready, demo]);
  function change(
    next: Workspace | ((w: Workspace) => Workspace),
    undo = true,
  ) {
    if (undo) setHistory((h) => [...h.slice(-39), workspace]);
    setWorkspace((w) => {
      let value = typeof next === "function" ? next(w) : next;
      if (
        w.plan &&
        value.plan === w.plan &&
        (value.draft !== w.draft ||
          value.brief !== w.brief ||
          value.mustPlay !== w.mustPlay ||
          value.banned !== w.banned)
      ) {
        value = {
          ...value,
          plan: undefined,
          draft: value.draft.map((entry) => {
            const { semitones, performanceKey, transitionInfo, ...manual } =
              entry;
            void semitones;
            void performanceKey;
            void transitionInfo;
            return manual;
          }),
        };
      }
      return value;
    });
  }
  function patch(value: Partial<Workspace>) {
    change({ ...workspace, ...value });
  }
  function undo() {
    const prev = history.at(-1);
    if (prev) {
      setWorkspace(prev);
      setHistory((h) => h.slice(0, -1));
    }
  }
  const folders = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of tracks) {
      const parts = t.folder.split("/");
      for (let i = 1; i <= parts.length; i++) {
        const path = parts.slice(0, i).join("/");
        if (path && parts[i - 1]) map.set(path, (map.get(path) || 0) + 1);
      }
    }
    return [...map]
      .filter(([p]) => p.split("/").filter(Boolean).length >= 2)
      .map(([path, count]) => ({ path, count }))
      .sort((a, b) => a.path.localeCompare(b.path));
  }, [tracks]);
  const collection = library.collections.find((c) => scope === `list:${c.id}`);
  const scopeTitle =
    scope === "all"
      ? "All tracks"
      : scope === "selected"
        ? "Selected pool"
        : collection?.name || leaf(scope.slice(7));
  const filtered = useMemo(() => {
    const list = collection ? new Set(collection.trackIds) : null;
    const search = query.toLowerCase().trim();
    const orderedTracks = collection
      ? collection.trackIds
          .map((id) => byId.get(id))
          .filter((t): t is Track => Boolean(t))
      : tracks;
    let rows = orderedTracks.filter((t) => {
      if (scope === "selected" && !selected.has(t.id)) return false;
      if (scope.startsWith("list:") && !list?.has(t.id)) return false;
      if (
        scope.startsWith("folder:") &&
        !(
          t.folder === scope.slice(7) ||
          t.folder.startsWith(scope.slice(7) + "/")
        )
      )
        return false;
      if (
        search &&
        !`${t.title} ${t.artist} ${t.genre}`.toLowerCase().includes(search)
      )
        return false;
      if (metadataFilter === "cues" && !t.cues.some((c) => c.type === "cue"))
        return false;
      if (metadataFilter === "missing" && t.bpm && t.key) return false;
      return true;
    });
    if (sort !== "source")
      rows = [...rows].sort((a, b) =>
        sort === "bpm"
          ? (a.bpm ?? Infinity) - (b.bpm ?? Infinity)
          : sort === "title"
            ? a.title.localeCompare(b.title)
            : a.artist.localeCompare(b.artist),
      );
    return rows;
  }, [tracks, byId, scope, collection, query, sort, selected, metadataFilter]);
  const [otherLimit, setOtherLimit] = useState(20);
  const otherMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || scope === "all") return [];
    const current = new Set(filtered.map((t) => t.id));
    return tracks.filter(
      (t) =>
        !current.has(t.id) &&
        `${t.title} ${t.artist} ${t.genre}`.toLowerCase().includes(q) &&
        (metadataFilter !== "cues" || t.cues.some((c) => c.type === "cue")) &&
        (metadataFilter !== "missing" || !t.bpm || !t.key),
    );
  }, [tracks, filtered, query, scope, metadataFilter]);
  useEffect(() => setOtherLimit(20), [query, scope, metadataFilter]);
  useEffect(() => {
    setLimit(80);
  }, [scope, query, sort, metadataFilter]);
  function selectLibrary(
    id: string,
    event: ReactMouseEvent<HTMLElement>,
    orderedIds: string[],
  ) {
    const checkbox = (event.target as HTMLElement).closest(
      'input[type="checkbox"]',
    );
    const toggle = Boolean(checkbox) || event.ctrlKey || event.metaKey;
    const next = toggle ? new Set(workspace.selectedIds) : new Set<string>();
    const from = orderedIds.indexOf(selectionAnchor.current || "");
    const to = orderedIds.indexOf(id);
    if (event.shiftKey && from >= 0 && to >= 0) {
      for (const tid of orderedIds.slice(
        Math.min(from, to),
        Math.max(from, to) + 1,
      ))
        next.add(tid);
    } else if (toggle && next.has(id)) next.delete(id);
    else next.add(id);
    if (!event.shiftKey) selectionAnchor.current = id;
    patch({ selectedIds: [...next] });
  }
  function selectSet(
    id: string,
    modifiers: { toggle: boolean; range: boolean },
  ) {
    const ids = workspace.draft.map((e) => e.trackId),
      from = ids.indexOf(setSelectionAnchor.current || ""),
      to = ids.indexOf(id);
    const next = modifiers.toggle ? new Set(setSelection) : new Set<string>();
    if (modifiers.range && from >= 0 && to >= 0)
      for (const tid of ids.slice(Math.min(from, to), Math.max(from, to) + 1))
        next.add(tid);
    else if (modifiers.toggle && next.has(id)) next.delete(id);
    else next.add(id);
    if (!modifiers.range) setSelectionAnchor.current = id;
    setSetSelection(next);
  }
  useEffect(
    () =>
      setSetSelection((current) => {
        const ids = new Set(workspace.draft.map((e) => e.trackId));
        return [...current].every((id) => ids.has(id))
          ? current
          : new Set([...current].filter((id) => ids.has(id)));
      }),
    [workspace.draft],
  );
  function openLibraryMenu(event: ReactMouseEvent<HTMLElement>, id: string) {
    event.preventDefault();
    event.stopPropagation();
    const ids = selected.has(id) ? [...selected] : [id];
    if (!selected.has(id)) patch({ selectedIds: ids });
    setLibraryMenu({ ids, x: event.clientX, y: event.clientY });
  }
  function setVisibleSelection(value: boolean) {
    const next = new Set(selected);
    for (const t of filtered) {
      if (value) next.add(t.id);
      else next.delete(t.id);
    }
    patch({ selectedIds: [...next] });
  }
  function toggleRule(id: string, rule: "mustPlay" | "banned") {
    const next = new Set(workspace[rule]);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    const other = rule === "mustPlay" ? "banned" : "mustPlay";
    patch({
      [rule]: [...next],
      [other]: workspace[other].filter((t) => t !== id),
    });
  }
  function editDraft(next: Entry[]) {
    const before = workspace.draft;
    if (next.length === before.length) {
      const message = reorderError(before, next);
      if (message) {
        notify(message);
        return false;
      }
    }
    for (let i = 0; i < before.length; i++) {
      const e = before[i];
      if (
        (e.locked || e.anchor?.kind === "position") &&
        next[i]?.trackId !== e.trackId
      ) {
        notify("Unlock that position before moving tracks across it.");
        return false;
      }
      if (e.transitionLocked) {
        const ni = next.findIndex((n) => n.trackId === e.trackId);
        if (ni === -1 || next[ni + 1]?.trackId !== before[i + 1]?.trackId) {
          notify("Unlock that transition before separating the pair.");
          return false;
        }
      }
    }
    patch({ draft: next });
    return true;
  }
  function add(ids: string[]) {
    const newIds = ids.filter(
      (id) => byId.has(id) && !draftIds.has(id) && !banned.has(id),
    );
    if (!newIds.length) {
      notify("Choose tracks that are not already in the set or excluded.");
      return;
    }
    patch({
      draft: [
        ...workspace.draft,
        ...newIds.map((trackId) => ({
          trackId,
          locked: false,
          transitionLocked: false,
        })),
      ],
    });
    notify(
      `Added ${newIds.length} ${newIds.length === 1 ? "track" : "tracks"} in library order.`,
    );
  }
  function placeSelected(
    section: NonNullable<Entry["section"]>,
    chosen = workspace.selectedIds,
  ) {
    const ids = chosen.filter((id) => byId.has(id) && !banned.has(id));
    if (!ids.length) {
      notify("Select tracks that are not excluded first.");
      return;
    }
    const placed = new Set(ids);
    patch({
      draft: [
        ...workspace.draft.map((entry) =>
          placed.has(entry.trackId) ? { ...entry, section } : entry,
        ),
        ...ids
          .filter((id) => !draftIds.has(id))
          .map((trackId) => ({
            trackId,
            locked: false,
            transitionLocked: false,
            section,
          })),
      ],
    });
    notify(
      `${ids.length} ${ids.length === 1 ? "track" : "tracks"} aimed at the ${section}. Pinned positions and locks take priority.`,
    );
  }
  function move(from: number, to: number) {
    if (to < 0 || to >= workspace.draft.length) return;
    const next = [...workspace.draft];
    const [e] = next.splice(from, 1);
    next.splice(to, 0, e);
    editDraft(next);
  }
  function setEntry(id: string, value: Partial<Entry>) {
    const endpoint =
      value.anchor?.kind === "progress" &&
      [0, 100].includes(Number(value.anchor.value))
        ? Number(value.anchor.value)
        : null;
    patch({
      draft: workspace.draft.map((entry) => {
        if (entry.trackId === id) return { ...entry, ...value };
        if (
          endpoint !== null &&
          entry.anchor?.kind === "progress" &&
          Number(entry.anchor.value) === endpoint
        ) {
          return { ...entry, anchor: undefined };
        }
        return entry;
      }),
    });
  }
  function reorderSet(ids: string[], beforeId: string | null) {
    const before = workspaceRef.current.draft;
    const next = reorderEntries(before, ids, beforeId);
    const message = reorderError(before, next);
    if (message) {
      notify(message);
      return false;
    }
    if (next.every((entry, i) => entry.trackId === before[i]?.trackId))
      return true;
    return editDraft(next);
  }
  function bulkSet(ids: string[], action: SetBulkAction) {
    const chosen = new Set(ids);
    if (action === "remove") {
      editDraft(workspace.draft.filter((e) => !chosen.has(e.trackId)));
      return;
    }
    if (action.startsWith("section:") && action !== "section:clear") {
      placeSelected(action.split(":")[1] as NonNullable<Entry["section"]>, ids);
      return;
    }
    if (action === "mustPlay") {
      patch({
        mustPlay: [...new Set([...workspace.mustPlay, ...ids])],
        banned: workspace.banned.filter((id) => !chosen.has(id)),
      });
      return;
    }
    patch({
      draft: workspace.draft.map((entry) =>
        !chosen.has(entry.trackId)
          ? entry
          : action === "lock"
            ? { ...entry, locked: true }
            : action === "unlock"
              ? { ...entry, locked: false }
              : action === "anchor:clear"
                ? { ...entry, anchor: undefined }
                : { ...entry, section: undefined },
      ),
    });
  }
  function drop(e: React.DragEvent, index?: number) {
    e.preventDefault();
    e.stopPropagation();
    let ids: string[] = [];
    try {
      const value = JSON.parse(
        e.dataTransfer.getData("application/x-crate-tracks") || "[]",
      );
      if (Array.isArray(value))
        ids = value.filter(
          (id): id is string => typeof id === "string" && byId.has(id),
        );
    } catch {
      /* ordinary single-track fallback */
    }
    if (!ids.length) {
      const id = e.dataTransfer.getData("application/x-crate-track");
      if (byId.has(id)) ids = [id];
    }
    ids = [...new Set(ids)].filter((id) => !banned.has(id));
    if (!ids.length) return;
    const beforeId =
      index === undefined ? null : workspace.draft[index]?.trackId || null;
    const base = [
      ...workspace.draft,
      ...ids
        .filter((id) => !draftIds.has(id))
        .map((trackId) => ({
          trackId,
          locked: false,
          transitionLocked: false,
        })),
    ];
    const next = reorderEntries(base, ids, beforeId);
    const message = reorderError(base, next);
    if (message) {
      notify(message);
      return;
    }
    editDraft(next);
  }
  function pinTrack(id: string) {
    const index = workspace.draft.findIndex((e) => e.trackId === id);
    if (index >= 0) {
      const entry = workspace.draft[index];
      setEntry(id, {
        anchor: entry.anchor
          ? undefined
          : { kind: "position", value: String(index + 1) },
      });
    } else if (!banned.has(id)) {
      const slot = workspace.draft.length + 1;
      patch({
        draft: [
          ...workspace.draft,
          {
            trackId: id,
            locked: false,
            transitionLocked: false,
            anchor: { kind: "position", value: String(slot) },
          },
        ],
      });
    }
  }
  function updatePreferences(value: Preferences, planning = true) {
    const revision = ++preferenceRevision.current;
    setPreferences(value);
    setExportFormat(value.defaultExport);
    if (
      planning &&
      (value.playFraction !== playFraction || value.scoring !== scoring)
    ) {
      change((current) => ({
        ...current,
        brief: {
          ...current.brief,
          scoring: value.scoring,
          playFraction: value.playFraction,
        },
      }));
    }
    preferenceQueue.current = preferenceQueue.current
      .catch(() => {})
      .then(async () => {
        if (revision !== preferenceRevision.current || !window.crate) return;
        try {
          await window.crate.preferences(value);
        } catch (error) {
          if (revision === preferenceRevision.current) {
            notify(
              `Preferences changed locally but could not be saved: ${err(error)}`,
            );
          }
        }
      });
  }
  function displayPreference(value: Partial<Preferences>) {
    updatePreferences({ ...preferences, ...value }, false);
  }
  function toggleKeys() {
    displayPreference({
      keyNotation:
        preferences.keyNotation === "camelot" ? "standard" : "camelot",
    });
  }
  const anchoredIds = new Set(
    workspace.draft.filter((e) => e.anchor).map((e) => e.trackId),
  );
  const sideCollection = library.collections.find(
    (c) => sideScope === `list:${c.id}`,
  );
  const sideTitle =
    sideScope === "all"
      ? "All tracks"
      : sideScope === "selected"
        ? "Selected pool"
        : sideCollection?.name || leaf(sideScope.slice(7));
  const sideTracks = useMemo(() => {
    const rows = (
      sideCollection
        ? sideCollection.trackIds
            .map((id) => byId.get(id))
            .filter((t): t is Track => Boolean(t))
        : tracks
    ).filter(
      (t) =>
        (sideScope !== "selected" || selected.has(t.id)) &&
        (!sideScope.startsWith("folder:") ||
          t.folder === sideScope.slice(7) ||
          t.folder.startsWith(sideScope.slice(7) + "/")) &&
        (!sideQuery.trim() ||
          `${t.title} ${t.artist} ${t.genre}`
            .toLowerCase()
            .includes(sideQuery.trim().toLowerCase())) &&
        (sideFilter !== "cues" || t.cues.some((c) => c.type === "cue")) &&
        (sideFilter !== "missing" || !t.bpm || !t.key),
    );
    return sideSort === "source"
      ? rows
      : [...rows].sort((a, b) =>
          sideSort === "bpm"
            ? (a.bpm ?? Infinity) - (b.bpm ?? Infinity)
            : sideSort === "title"
              ? a.title.localeCompare(b.title)
              : a.artist.localeCompare(b.artist),
        );
  }, [
    sideCollection,
    tracks,
    byId,
    sideScope,
    selected,
    sideQuery,
    sideFilter,
    sideSort,
  ]);
  useEffect(
    () => setSideLimit(80),
    [sideScope, sideQuery, sideFilter, sideSort],
  );
  function changeVisibleSelection(ids: string[], value: boolean) {
    const next = new Set(selected);
    for (const id of ids) {
      if (value) next.add(id);
      else next.delete(id);
    }
    patch({ selectedIds: [...next] });
  }
  function openSide() {
    displayPreference({
      sideLibraryOpen: !preferences.sideLibraryOpen,
      ...(!preferences.sideLibraryOpen
        ? { libraryView: "rows" as const, sideLibraryView: "rows" as const }
        : {}),
    });
  }
  function sourcePicker(
    value: string,
    onChange: (scope: string) => void,
    label: string,
  ) {
    return (
      <label className="source-picker">
        {label}
        <select
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="all">All tracks</option>
          <option value="selected">Selected pool</option>
          <optgroup label="Lists">
            {library.collections.map((c) => (
              <option key={c.id} value={`list:${c.id}`}>
                {c.name}
              </option>
            ))}
          </optgroup>
          <optgroup label="Folders">
            {folders.map((f) => (
              <option key={f.path} value={`folder:${f.path}`}>
                {leaf(f.path)}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
    );
  }
  function viewButtons(side = false) {
    const value = side ? preferences.sideLibraryView : preferences.libraryView;
    return (
      <div
        className="library-view-switch"
        role="group"
        aria-label={side ? "Side library view" : "Library view"}
      >
        {(
          [
            ["tiles", "Squares"],
            ["rows", "Rows"],
            ["double", "Double"],
          ] as const
        ).map(([v, label]) => (
          <button
            key={v}
            aria-pressed={value === v}
            onClick={() =>
              displayPreference(
                side ? { sideLibraryView: v } : { libraryView: v },
              )
            }
          >
            {label}
          </button>
        ))}
      </div>
    );
  }
  function libraryActions(): SelectionAction[] {
    if (!libraryMenu) return [];
    const ids = libraryMenu.ids,
      chosen = new Set(ids),
      hasAbsent = ids.some((id) => !draftIds.has(id));
    const actions: SelectionAction[] = [
      {
        label: "Add to set",
        onSelect: () => add(ids),
        disabled: ids.every((id) => draftIds.has(id) || banned.has(id)),
      },
      ...(["start", "middle", "end"] as const).map((section) => ({
        label: `${hasAbsent ? "Add" : "Put"} towards ${section}`,
        onSelect: () => placeSelected(section, ids),
      })),
      {
        label: "Clear section preference",
        onSelect: () => bulkSet(ids, "section:clear"),
      },
      { label: "Must play selected", onSelect: () => bulkSet(ids, "mustPlay") },
      {
        label: "Exclude from planning",
        onSelect: () =>
          patch({
            banned: [...new Set([...workspace.banned, ...ids])],
            mustPlay: workspace.mustPlay.filter((id) => !chosen.has(id)),
          }),
      },
      {
        label: "Allow in planning",
        onSelect: () =>
          patch({ banned: workspace.banned.filter((id) => !chosen.has(id)) }),
      },
      {
        label: "Lock set positions",
        onSelect: () => bulkSet(ids, "lock"),
        disabled: !ids.some((id) => draftIds.has(id)),
      },
      {
        label: "Unlock set positions",
        onSelect: () => bulkSet(ids, "unlock"),
        disabled: !ids.some((id) => draftIds.has(id)),
      },
      { label: "Clear anchors", onSelect: () => bulkSet(ids, "anchor:clear") },
      {
        label: "Remove from set",
        onSelect: () => bulkSet(ids, "remove"),
        danger: true,
        disabled: !ids.some((id) => draftIds.has(id)),
      },
    ];
    if (ids.length === 1) {
      const track = byId.get(ids[0]);
      if (track)
        actions.unshift(
          { label: "Preview", onSelect: () => player.toggle(track) },
          { label: "Track details", onSelect: () => setInspect(track) },
        );
    }
    return actions;
  }
  const elapsed: number[] = [];
  let total = 0,
    unknownDuration = 0;
  workspace.draft.forEach((e) => {
    elapsed.push(total * playFraction);
    const d = byId.get(e.trackId)?.duration;
    if (d) total += d;
    else unknownDuration++;
  });
  const missingMust = workspace.mustPlay.filter(
    (id) => !draftIds.has(id),
  ).length;
  const excludedInSet = workspace.draft.filter((e) =>
    banned.has(e.trackId),
  ).length;
  function loadDemo() {
    player.stop();
    setDemo(true);
    setLibrary({
      tracks: demoTracks,
      collections: demoLists,
      workspace: null,
      report: null,
      engine: { implemented: false, version: null },
    });
    setWorkspace({
      ...emptyWorkspace(preferences),
      name: "Night drive · demo",
      selectedIds: demoTracks.map((t) => t.id),
      draft: demoTracks.slice(0, 5).map((t, i) => ({
        trackId: t.id,
        locked: i === 0,
        transitionLocked: false,
        ...(i === 0
          ? { anchor: { kind: "position" as const, value: "1" } }
          : {}),
      })),
    });
    setHistory([]);
    setScope("all");
    setSaveState("Demo · not saved");
    notify("Fictional demo library. Your real catalog is unchanged.");
  }
  async function leaveDemo() {
    if (!window.crate) {
      setDemo(false);
      setLibrary({ ...library, tracks: [], collections: [] });
      setWorkspace(emptyWorkspace(preferences));
      return;
    }
    try {
      const data = await window.crate.load();
      setLibrary(data);
      setWorkspace(
        data.workspace ||
          emptyWorkspace({ ...defaultPreferences, ...data.preferences }),
      );
      setDemo(false);
      setHistory([]);
      setScope("all");
    } catch (e) {
      notify(err(e));
    }
  }
  async function generate() {
    if (!window.crate || demo) {
      notify("Import your library in the desktop app to generate a set.");
      return;
    }
    const snapshot = workspace;
    const poolIds = workspace.selectedIds.length
      ? workspace.selectedIds
      : filtered.map((t) => t.id);
    setGenerating(true);
    try {
      const result = await window.crate.generate({
        workspace: {
          ...snapshot,
          brief: { ...snapshot.brief, scoring, playFraction },
        },
        poolIds,
      });
      if (workspaceRef.current !== snapshot) {
        notify(
          "The set changed during generation. Try again with the updated brief.",
        );
        return;
      }
      if (result.status !== "ok" || !result.entries) {
        notify(
          result.message ||
            "No valid order was found. The existing set was kept.",
        );
        return;
      }
      player.stop();
      change({
        ...snapshot,
        brief: { ...snapshot.brief, scoring, playFraction },
        draft: result.entries,
        plan: {
          algorithm: result.algorithm!,
          score: result.score!,
          seconds: result.seconds!,
          notes: result.notes,
          stats: result.stats,
        },
      });
      notify(
        `Generated ${result.entries.length} tracks. Undo restores the previous set.`,
      );
    } catch (error) {
      notify(err(error));
    } finally {
      setGenerating(false);
    }
  }
  async function exportSet() {
    if (!window.crate || demo) {
      notify(
        "Export is available for your imported library in the desktop app.",
      );
      return;
    }
    setBusy(true);
    try {
      const result = await window.crate.exportSet(workspace, exportFormat);
      if (result.saved) {
        notify(`Exported ${leaf(result.path || "playlist")}`);
        setModal(null);
      }
    } catch (e) {
      notify(err(e));
    } finally {
      setBusy(false);
    }
  }
  async function project(action: "save" | "open") {
    if (!window.crate || demo) {
      notify(
        "Project files are available for imported libraries in the desktop app.",
      );
      return;
    }
    try {
      if (action === "save") {
        const result = await window.crate.saveProject(workspace);
        if (result.saved) notify("Project copy saved.");
      } else {
        const result = await window.crate.openProject();
        if (result) {
          change(result);
          notify("Project opened.");
        }
      }
    } catch (e) {
      notify(err(e));
    }
  }
  const sourceItems =
    sourceTab === "lists"
      ? library.collections.filter((c) =>
          c.name.toLowerCase().includes(sourceSearch.toLowerCase()),
        )
      : [];
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="traffic-space" />
        <div className="brand">
          <span className="brand-icon">
            <Layers3 size={21} />
          </span>
          crate relay<span className="beta">EARLY</span>
        </div>
        <div className="side-section-label">WORKSPACE</div>
        <button
          className={`nav-item ${scope === "all" ? "active" : ""}`}
          onClick={() => setScope("all")}
        >
          <Library size={17} />
          All tracks<span>{tracks.length.toLocaleString()}</span>
        </button>
        <button
          className={`nav-item ${scope === "selected" ? "active" : ""}`}
          onClick={() => setScope("selected")}
        >
          <Check size={17} />
          Selected pool<span>{selected.size}</span>
        </button>
        <button className="nav-item" onClick={() => setModal("import")}>
          <Plus size={17} />
          Import library
        </button>
        <div className="source-tabs">
          <button
            className={sourceTab === "lists" ? "active" : ""}
            onClick={() => setSourceTab("lists")}
          >
            Lists <span>{library.collections.length}</span>
          </button>
          <button
            className={sourceTab === "folders" ? "active" : ""}
            onClick={() => setSourceTab("folders")}
          >
            Folders
          </button>
        </div>
        <div className="source-search">
          <Search size={13} />
          <input
            aria-label="Find a source"
            placeholder="Find a source…"
            value={sourceSearch}
            onChange={(e) => setSourceSearch(e.target.value)}
          />
        </div>
        <div className="sources">
          {sourceItems.map((c) => (
            <button
              key={c.id}
              className={`source-item ${scope === `list:${c.id}` ? "active" : ""}`}
              title={`${c.group} / ${c.name}`}
              onClick={() => setScope(`list:${c.id}`)}
            >
              <ListMusic size={15} />
              <span>{c.name}</span>
              <small>{c.trackIds.length}</small>
            </button>
          ))}
          {sourceTab === "folders" &&
            folders
              .filter((f) =>
                f.path.toLowerCase().includes(sourceSearch.toLowerCase()),
              )
              .map((f) => (
                <button
                  key={f.path}
                  className={`source-item ${scope === `folder:${f.path}` ? "active" : ""}`}
                  onClick={() => setScope(`folder:${f.path}`)}
                  title={f.path}
                >
                  <Folder size={14} />
                  <span>{leaf(f.path)}</span>
                  <small>{f.count}</small>
                </button>
              ))}
          {sourceTab === "lists" && !sourceItems.length && (
            <p className="side-empty">
              {tracks.length
                ? "No matching lists. Import MyLists to bring them in."
                : "Your playlists will live here."}
            </p>
          )}
        </div>
        <div className="side-bottom">
          <button className="local-card" onClick={() => setModal("report")}>
            <span className="online-dot" />
            <div>
              <strong>
                {demo
                  ? "Demo library"
                  : library.report?.source || "Local workspace"}
              </strong>
              <small>
                {demo ? "Fictional tracks" : "Your music stays yours"}
              </small>
            </div>
            <ChevronRight size={14} />
          </button>
          <button className="nav-item" onClick={() => setModal("help")}>
            <HelpCircle size={16} />
            Workspace guide
            <ArrowUpRight size={13} />
          </button>
        </div>
      </aside>
      <main className={`main ${player.track ? "has-preview" : ""}`}>
        <div className="titlebar">
          <span>
            <span className="crumb">WORKSPACE</span>
            <ChevronRight size={12} />
            Set builder
          </span>
          <div>
            <span className="save-state">
              <span className="online-dot" />
              {saveState}
            </span>
            <button
              className="icon"
              title="Settings"
              aria-label="Settings"
              onClick={() =>
                setView(view === "settings" ? "workspace" : "settings")
              }
            >
              <Settings size={19} />
            </button>
          </div>
        </div>
        {view === "settings" ? (
          <SettingsPage
            preferences={{ ...preferences, scoring, playFraction }}
            onChange={updatePreferences}
            brief={workspace.brief}
            onChangeBrief={(brief) => patch({ brief })}
            onBack={() => setView("workspace")}
            report={library.report}
            onImport={() => setModal("import")}
          />
        ) : (
          <>
            <header className="workspace-header">
              <div className="name-wrap">
                <input
                  className="set-name"
                  aria-label="Set name"
                  maxLength={200}
                  value={workspace.name}
                  onChange={(e) =>
                    change({ ...workspace, name: e.target.value }, false)
                  }
                  onBlur={() => {
                    if (!workspace.name.trim()) patch({ name: "Untitled set" });
                  }}
                />
              </div>
              <div className="header-actions">
                {demo && (
                  <button className="button" onClick={leaveDemo}>
                    Exit demo
                  </button>
                )}
                <button
                  className="button"
                  onClick={() => project("open")}
                  title="Open project"
                >
                  <FolderOpen size={16} />
                  <span>Open</span>
                </button>
                <button className="button" onClick={() => project("save")}>
                  <FileJson size={15} />
                  <span>Save copy</span>
                </button>
                <button
                  className="button primary"
                  disabled={!workspace.draft.length}
                  onClick={() => setModal("export")}
                >
                  <Download size={16} />
                  Export set
                </button>
              </div>
            </header>
            <div className="workspace-grid">
              <section
                className="set-panel"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => drop(e)}
              >
                <div className="panel-heading">
                  <div>
                    <h2>
                      Your set<span>{workspace.draft.length} tracks</span>
                    </h2>
                  </div>
                  <div className="row-actions">
                    <button
                      className="icon"
                      disabled={!history.length}
                      title="Undo"
                      aria-label="Undo"
                      onClick={undo}
                    >
                      <Undo2 size={17} />
                    </button>
                  </div>
                </div>
                <div className="set-summary">
                  <span title="Based on your mixing pace in Settings">
                    <Clock3 size={13} />≈ {duration(total * playFraction)}
                    <small>
                      estimated set · {Math.round(playFraction * 100)}% pace
                      {unknownDuration ? " · incomplete" : ""}
                    </small>
                  </span>
                  <span>
                    <Clock3 size={13} />
                    {duration(total)}{" "}
                    <small>
                      full-track sum{unknownDuration ? " · incomplete" : ""}
                    </small>
                  </span>
                  <span>
                    {workspace.draft.filter((e) => e.locked || e.anchor).length}{" "}
                    pinned
                    <Pin size={12} />
                  </span>
                </div>
                <div className="set-viewers">
                  <SetGraph
                    entries={workspace.draft}
                    selectedSetIds={setSelection}
                    onSelectSet={selectSet}
                    onReorder={reorderSet}
                    onBulkAction={bulkSet}
                    playFraction={playFraction}
                    keyNotation={preferences.keyNotation}
                    onToggleKeyNotation={toggleKeys}
                    byId={byId}
                    elapsed={elapsed}
                    showArtwork={preferences.showArtwork}
                    playingId={player.playing ? player.track?.id || null : null}
                    onPreview={player.toggle}
                    onInspect={setInspect}
                    onChangeEntry={setEntry}
                    onMove={move}
                    onRemove={(id) =>
                      editDraft(workspace.draft.filter((e) => e.trackId !== id))
                    }
                    onDrop={drop}
                    must={must}
                    onMust={(id) => toggleRule(id, "mustPlay")}
                    notify={notify}
                  />
                  <SetOutline
                    entries={workspace.draft}
                    byId={byId}
                    showArtwork={preferences.showArtwork}
                    keyNotation={preferences.keyNotation}
                    onToggleKeyNotation={toggleKeys}
                    onInspect={setInspect}
                  />
                </div>
                <div className="set-health">
                  <span>
                    {missingMust
                      ? `${missingMust} must-play ${missingMust === 1 ? "missing" : "tracks missing"}`
                      : excludedInSet
                        ? `${excludedInSet} excluded tracks in set`
                        : workspace.draft.length
                          ? workspace.plan
                            ? `Optimized draft · cost ${workspace.plan.score.toFixed(2)}`
                            : "Manual order"
                          : "Ready for your first track"}
                  </span>
                  <button
                    className="set-preferences-link"
                    onClick={() => setView("settings")}
                    title="Adjust transition priorities and mixing pace"
                  >
                    <Settings size={13} /> Priorities & pace
                  </button>
                </div>
                {workspace.plan && (
                  <details className="plan-details">
                    <summary>Why this order</summary>
                    <ul>
                      {workspace.plan.notes.map((note, index) => (
                        <li key={index}>{note}</li>
                      ))}
                    </ul>
                    <ol>
                      {workspace.draft.map((entry, index) => (
                        <li key={entry.trackId}>
                          <strong>{byId.get(entry.trackId)?.title}</strong>
                          {index === 0 ||
                          workspace.draft[index - 1].breakAfter ? (
                            <span>
                              {index === 0 ? "Opener" : "Act opener"} · cost{" "}
                              {entry.transitionInfo?.cost.toFixed(2)}
                            </span>
                          ) : (
                            <span>
                              {entry.transitionInfo?.keyRelation} ·{" "}
                              {entry.transitionInfo?.bpmChangePercent === null
                                ? "unknown BPM"
                                : `${entry.transitionInfo?.bpmChangePercent?.toFixed(1)}% BPM gap`}{" "}
                              · cost {entry.transitionInfo?.cost.toFixed(2)}
                            </span>
                          )}
                          {entry.transitionInfo && (
                            <span>
                              Weighted costs: tempo{" "}
                              {entry.transitionInfo.tempoCost.toFixed(2)}
                              {" · "}key{" "}
                              {entry.transitionInfo.keyCost.toFixed(2)}
                              {Boolean(entry.transitionInfo.sectionCost) &&
                                ` · section ${entry.transitionInfo.sectionCost!.toFixed(2)}`}
                              {Boolean(entry.semitones) &&
                                ` · key shift ${(entry.transitionInfo.shiftCost ?? Math.abs(entry.semitones!) * 0.5).toFixed(2)}`}
                            </span>
                          )}
                          {Boolean(entry.semitones) && (
                            <span>
                              Controller key shift:{" "}
                              {entry.semitones! > 0 ? "+" : ""}
                              {entry.semitones} semitone
                            </span>
                          )}
                        </li>
                      ))}
                    </ol>
                    <p>
                      {workspace.plan.stats.states} states ·{" "}
                      {workspace.plan.stats.edgesScored} scored candidate edges
                      · {workspace.plan.stats.backtracks} backtracks
                      {workspace.plan.stats.optimizationChecks !==
                        undefined && (
                        <>
                          {" "}
                          · {workspace.plan.stats.improvements ?? 0}{" "}
                          improvements from{" "}
                          {workspace.plan.stats.optimizationChecks} checks
                        </>
                      )}
                    </p>
                  </details>
                )}
                <footer className="set-generate-bar">
                  {" "}
                  <button
                    className="button engine-button"
                    title="Optimize the selected tracks or current source while keeping anchors and locks"
                    disabled={generating}
                    onClick={generate}
                  >
                    <Sparkles size={15} />
                    {generating ? "Generating…" : "Generate"}
                    <ChevronRight size={14} />
                  </button>
                </footer>
              </section>
              <div
                className={`library-panes ${preferences.sideLibraryOpen ? "has-side-library" : ""}`}
              >
                <LibraryPane
                  title={scopeTitle}
                  tracks={filtered.slice(0, limit)}
                  totalCount={filtered.length}
                  view={preferences.libraryView}
                  selectedIds={selected}
                  draftIds={draftIds}
                  mustIds={must}
                  bannedIds={banned}
                  anchoredIds={anchoredIds}
                  playingId={player.playing ? player.track?.id : null}
                  keyNotation={preferences.keyNotation}
                  onToggleKeyNotation={toggleKeys}
                  onSelect={selectLibrary}
                  onContextMenu={openLibraryMenu}
                  onPreview={(t) => player.toggle(t)}
                  onInspect={setInspect}
                  onAdd={(id) => add([id])}
                  onPin={pinTrack}
                  query={query}
                  onQueryChange={setQuery}
                  sort={sort}
                  onSortChange={setSort}
                  metadataFilter={metadataFilter}
                  onMetadataFilterChange={setMetadataFilter}
                  sourcePicker={
                    preferences.sideLibraryOpen
                      ? sourcePicker(scope, setScope, "Main list")
                      : undefined
                  }
                  toolbar={
                    <>
                      {viewButtons()}
                      <button
                        className="button side-list-toggle"
                        aria-pressed={preferences.sideLibraryOpen}
                        onClick={openSide}
                      >
                        {preferences.sideLibraryOpen
                          ? "Close side list"
                          : "Open side list"}
                      </button>
                    </>
                  }
                  onSelectAll={() => setVisibleSelection(true)}
                  onClearSelection={() => setVisibleSelection(false)}
                  onLoadMore={() => setLimit((v) => v + 100)}
                  extraTracks={otherMatches.slice(0, otherLimit)}
                  extraCount={otherMatches.length}
                  onLoadMoreExtra={() => setOtherLimit((v) => v + 30)}
                  showArtwork={preferences.showArtwork}
                  onImport={() => setModal("import")}
                  emptyContent={
                    <div className="empty-library">
                      <h3>
                        {tracks.length
                          ? "No tracks in this view."
                          : "No library loaded."}
                      </h3>
                      <button
                        className="button"
                        onClick={() =>
                          tracks.length
                            ? (setQuery(""),
                              setScope("all"),
                              setMetadataFilter("all"))
                            : setModal("import")
                        }
                      >
                        {tracks.length ? "Reset filters" : "Import a database"}
                      </button>
                      {!tracks.length && (
                        <button className="text-button" onClick={loadDemo}>
                          Explore a fictional demo
                        </button>
                      )}
                    </div>
                  }
                  footer={
                    <>
                      <span>
                        <strong>{selected.size}</strong> selected{" "}
                        {selected.size > 0 && (
                          <button onClick={() => patch({ selectedIds: [] })}>
                            Clear selection
                          </button>
                        )}
                      </span>
                      <button
                        className="button"
                        disabled={!selected.size}
                        onClick={() => add(workspace.selectedIds)}
                      >
                        Add to set
                      </button>
                    </>
                  }
                />
                {preferences.sideLibraryOpen && (
                  <LibraryPane
                    title={`Side · ${sideTitle}`}
                    tracks={sideTracks.slice(0, sideLimit)}
                    totalCount={sideTracks.length}
                    view={preferences.sideLibraryView}
                    selectedIds={selected}
                    draftIds={draftIds}
                    mustIds={must}
                    bannedIds={banned}
                    anchoredIds={anchoredIds}
                    playingId={player.playing ? player.track?.id : null}
                    keyNotation={preferences.keyNotation}
                    onToggleKeyNotation={toggleKeys}
                    onSelect={selectLibrary}
                    onContextMenu={openLibraryMenu}
                    onPreview={(t) => player.toggle(t)}
                    onInspect={setInspect}
                    onAdd={(id) => add([id])}
                    onPin={pinTrack}
                    query={sideQuery}
                    onQueryChange={setSideQuery}
                    sort={sideSort}
                    onSortChange={setSideSort}
                    metadataFilter={sideFilter}
                    onMetadataFilterChange={setSideFilter}
                    sourcePicker={sourcePicker(
                      sideScope,
                      setSideScope,
                      "Side list",
                    )}
                    toolbar={viewButtons(true)}
                    showArtwork={preferences.showArtwork}
                    onSelectAll={() =>
                      changeVisibleSelection(
                        sideTracks.map((t) => t.id),
                        true,
                      )
                    }
                    onClearSelection={() =>
                      changeVisibleSelection(
                        sideTracks.map((t) => t.id),
                        false,
                      )
                    }
                    onLoadMore={() => setSideLimit((v) => v + 100)}
                    footer={<span>Right-click selected songs for actions</span>}
                  />
                )}
              </div>
            </div>
          </>
        )}
        <PreviewBar player={player} />
        {libraryMenu && (
          <SelectionMenu
            title={`${libraryMenu.ids.length} selected track${libraryMenu.ids.length === 1 ? "" : "s"}`}
            x={libraryMenu.x}
            y={libraryMenu.y}
            actions={libraryActions()}
            onClose={() => setLibraryMenu(null)}
          />
        )}

        <div className="app-footer">
          <span>
            <ShieldCheck size={12} />
            LOCAL & OFFLINE
          </span>
          <span>
            {demo
              ? "DEMO DATA · NO AUDIO"
              : `${library.report?.format === "VirtualDJ_Database" ? "VIRTUALDJ" : library.report?.format === "DJ_PLAYLISTS" ? "REKORDBOX" : library.report ? "CSV LIBRARY" : "NO LIBRARY"} · SOURCES READ ONLY`}
          </span>
          <span>CRATE RELAY / 0.4.0</span>
        </div>
      </main>
      {toast && (
        <div className="toast" role="status">
          <Check size={16} />
          {toast}
          <button
            className="icon"
            aria-label="Dismiss message"
            onClick={() => setToast("")}
          >
            <X size={14} />
          </button>
        </div>
      )}
      {modal === "import" && (
        <ImportDialog
          onClose={() => setModal(null)}
          hasLibrary={tracks.length > 0}
          onImported={(data) => {
            player.stop();
            clearArtworkCache();
            setLibrary(data);
            setWorkspace(emptyWorkspace(preferences));
            setDemo(false);
            setHistory([]);
            setScope("all");
            setQuery("");
            notify(
              `Imported ${data.tracks.length.toLocaleString()} tracks and ${data.collections.length} lists.`,
            );
          }}
        />
      )}
      {inspect && (
        <TrackDialog
          track={inspect}
          playing={player.track?.id === inspect.id && player.playing}
          onPreview={() => player.toggle(inspect)}
          must={must.has(inspect.id)}
          banned={banned.has(inspect.id)}
          onMust={() => toggleRule(inspect.id, "mustPlay")}
          onBan={() => toggleRule(inspect.id, "banned")}
          onClose={() => setInspect(null)}
          onAdd={() => {
            add([inspect.id]);
            setInspect(null);
          }}
        />
      )}

      {modal === "export" && (
        <Modal title="Export set" onClose={() => setModal(null)}>
          <div className="modal-body">
            <p className="muted">
              Export {workspace.draft.length} tracks in your manual order.
              Source databases remain untouched.
            </p>
            {[
              [
                "txt",
                "Numbered text list",
                "A simple numbered artist — title list.",
              ],
              [
                "m3u8",
                "Universal playlist",
                "A path-based playlist for compatible DJ software.",
              ],
              [
                "vdjfolder",
                "VirtualDJ list",
                "A new .vdjfolder file with ordered track references.",
              ],
              [
                "json",
                "Crate Relay project",
                "Keep anchors, locks and your set brief.",
              ],
            ].map(([value, title, description]) => (
              <label
                className={`export-option ${exportFormat === value ? "active" : ""}`}
                key={value}
              >
                <input
                  type="radio"
                  name="format"
                  checked={exportFormat === value}
                  onChange={() => setExportFormat(value)}
                />
                <div>
                  <strong>{title}</strong>
                  <p>{description}</p>
                </div>
                <span className="tag">.{value}</span>
              </label>
            ))}
            {(exportFormat === "m3u8" || exportFormat === "vdjfolder") && (
              <p className="notice">
                Music files must be accessible at the exported paths. Media
                availability has not been checked. Playlists do not carry cue
                data; cues remain in the DJ library.
              </p>
            )}
          </div>
          <footer>
            <span className="hint">Always creates a new file</span>
            <button
              className="button primary"
              disabled={busy}
              onClick={exportSet}
            >
              <Download size={15} />
              {busy
                ? "Exporting…"
                : exportFormat === "txt"
                  ? "Export text"
                  : exportFormat === "json"
                    ? "Save project"
                    : "Export playlist"}
            </button>
          </footer>
        </Modal>
      )}
      {modal === "report" && (
        <Modal title="Library health" onClose={() => setModal(null)}>
          <div className="modal-body">
            {library.report ? (
              <>
                <div className="detail-stats">
                  <div>
                    <span>TRACKS</span>
                    <strong>{library.report.tracks.toLocaleString()}</strong>
                  </div>
                  <div>
                    <span>LISTS</span>
                    <strong>{library.report.lists}</strong>
                  </div>
                  <div>
                    <span>CUES</span>
                    <strong>{library.report.cues.toLocaleString()}</strong>
                  </div>
                </div>
                <p>
                  {library.report.unknownBpm} without BPM ·{" "}
                  {library.report.unknownKey} without key
                </p>
                <p className="hint">
                  Explicitness remains unknown unless supplied.
                </p>
                {library.report.notes.map((n, i) => (
                  <p className="notice" key={i}>
                    {n}
                  </p>
                ))}
                <p className="hint">
                  Imported from {library.report.source}. Source files were read
                  only. Database paths and original values are preserved.
                </p>
              </>
            ) : (
              <p className="muted">
                {demo
                  ? "You are exploring fictional demo tracks."
                  : "Import a library to see its health report."}
              </p>
            )}
          </div>
          <footer>
            <span className="hint">No cloud connection</span>
            <button className="button primary" onClick={() => setModal(null)}>
              Done
            </button>
          </footer>
        </Modal>
      )}
      {modal === "help" && (
        <Modal
          title="From crate to running order."
          onClose={() => setModal(null)}
        >
          <div className="modal-body">
            <ol className="guide">
              <li>
                <strong>Bring in the whole collection.</strong>
                <p>
                  Import a VirtualDJ browser CSV, VirtualDJ database.xml with
                  optional MyLists, or a Rekordbox XML export. Include BPM, key
                  duration and file paths in CSV exports.
                </p>
              </li>
              <li>
                <strong>Choose the pool.</strong>
                <p>
                  Browse lists or folders. Search, select all in the current
                  view, or check individual tracks.
                </p>
              </li>
              <li>
                <strong>Build your set.</strong>
                <p>
                  Add tracks, drag to reorder, or use Alt + left/right arrow
                  keys. Use a song’s ⋯ menu for anchors, section preferences,
                  locks and act breaks. First song and Last song are exact
                  anchors; Start, Middle and End are flexible. Add an act break
                  for a deliberate stop or echo out; the next act is planned
                  separately. This is a performance cue, not an audio effect.
                </p>
              </li>
              <li>
                <strong>Make the brief yours.</strong>
                <p>
                  Generate arranges all selected tracks around your anchors and
                  locks. Settings lets you balance tempo and harmony and choose
                  how much of each song you normally play. Optional artist
                  spacing, content and controller rules are under Advanced
                  planning options. Undo restores the previous set.
                </p>
              </li>
              <li>
                <strong>Take it back to your DJ software.</strong>
                <p>
                  Export a new M3U8 or VirtualDJ list. Save a project copy to
                  keep your brief and anchors. Project files reopen against the
                  same imported library.
                </p>
              </li>
            </ol>
            <button
              className="button full"
              onClick={() => {
                setModal(null);
                loadDemo();
              }}
            >
              Explore fictional demo
            </button>
          </div>
          <footer>
            <span className="hint">Local catalog · automatic saving</span>
            <button className="button primary" onClick={() => setModal(null)}>
              Got it
            </button>
          </footer>
        </Modal>
      )}
    </div>
  );
}
