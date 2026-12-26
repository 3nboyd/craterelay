import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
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
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Undo2,
  X,
  Pin,
  MoreHorizontal,
  Database,
} from "lucide-react";
import { usePreview } from "./usePreview";
import { PreviewBar } from "./PreviewBar";
import { SetGraph } from "./SetGraph";
import { SourceTree } from "./SourceTree";
import {
  canonicalGroup,
  canonicalFolderPath,
  folderContains,
  groupTrackIds,
} from "./sourceTreeModel";
import { ResizeHandle } from "./ResizeHandle";
import type { CSSProperties } from "react";
import { Tutorial } from "./Tutorial";
import type { SetBulkAction } from "./SetGraph";
import { reorderEntries, reorderError } from "./dragging";
import { LibraryPane } from "./LibraryPane";
import { SelectionMenu } from "./SelectionMenu";
import type { SelectionAction } from "./SelectionMenu";
import type { MouseEvent as ReactMouseEvent } from "react";
import { SettingsPage } from "./SettingsPage";
import { clearArtworkCache } from "./Artwork";
import { Modal } from "./Modal";
import { HarmonySuggestions } from "./HarmonySuggestions";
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
function unrestricted(w: Workspace): Workspace {
  if (w.brief.explicitPolicy === "Any / unknown allowed") return w;
  return {
    ...w,
    brief: { ...w.brief, explicitPolicy: "Any / unknown allowed" },
    plan: undefined,
    draft: w.draft.map(
      ({ semitones, performanceKey, transitionInfo, ...entry }) => {
        void semitones;
        void performanceKey;
        void transitionInfo;
        return entry;
      },
    ),
  };
}
function hasSet(workspace: Workspace) {
  return Boolean(
    workspace.draft.length ||
    workspace.selectedIds.length ||
    workspace.mustPlay.length ||
    workspace.banned.length ||
    (workspace.name.trim() && workspace.name !== "Untitled set"),
  );
}
function rememberedWidth(key: string, fallback: number) {
  try {
    const n = Number(localStorage.getItem(key));
    return Number.isFinite(n) && n >= 220 && n <= 460 ? n : fallback;
  } catch {
    return fallback;
  }
}
export function App() {
  const [folderWidth, setFolderWidth] = useState(() =>
    rememberedWidth("crate.folderWidth", 285),
  );
  const [sideWidth, setSideWidth] = useState(() =>
    rememberedWidth("crate.sideWidth", 300),
  );
  const [sideCollapsed, setSideCollapsed] = useState(() => {
    try {
      return localStorage.getItem("crate.sideCollapsed") === "true";
    } catch {
      return false;
    }
  });
  const [browserTop, setBrowserTop] = useState(380);
  const [browserBottom, setBrowserBottom] = useState(8);
  const [windowWidth, setWindowWidth] = useState(window.innerWidth);
  const shellRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const resize = () => setWindowWidth(window.innerWidth);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  const maxFolders = Math.max(220, Math.min(460, windowWidth - 610));
  const actualFolderWidth = Math.min(folderWidth, maxFolders);
  const maxSide = Math.max(
    220,
    Math.min(460, windowWidth - actualFolderWidth - 410),
  );
  const actualSideWidth = Math.min(sideWidth, maxSide);
  useEffect(() => {
    try {
      localStorage.setItem("crate.folderWidth", String(folderWidth));
      localStorage.setItem("crate.sideWidth", String(sideWidth));
      localStorage.setItem("crate.sideCollapsed", String(sideCollapsed));
    } catch {}
  }, [folderWidth, sideWidth, sideCollapsed]);
  const [preferences, setPreferences] =
    useState<Preferences>(defaultPreferences);
  const [databaseMenu, setDatabaseMenu] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [switchingDatabase, setSwitchingDatabase] = useState(false);
  const [showHiddenDatabases, setShowHiddenDatabases] = useState(false);
  const [tutorial, setTutorial] = useState(false);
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
  const [launchChooser, setLaunchChooser] = useState(false);
  const [modal, setModal] = useState<
      "import" | "export" | "report" | "help" | null
    >(null),
    [inspect, setInspect] = useState<Track | null>(null);
  const [scope, setScope] = useState("all"),
    [sourceTab, setSourceTab] = useState<"lists" | "folders">("folders"),
    [sourceSearch, setSourceSearch] = useState(""),
    [query, setQuery] = useState(""),
    [limit, setLimit] = useState(80),
    [sort, setSort] = useState("source"),
    [metadataFilter, setMetadataFilter] = useState("all");
  const [folderShortcuts, setFolderShortcuts] = useState<
    Record<string, string[]>
  >(() => {
    try {
      const saved = JSON.parse(
        localStorage.getItem("crate.folderShortcuts") || "{}",
      );
      return Object.fromEntries(
        Object.entries(saved).filter(
          (entry): entry is [string, string[]] =>
            Array.isArray(entry[1]) &&
            entry[1].every(
              (scope) => typeof scope === "string" && scope.startsWith("folder:"),
            ),
        ),
      );
    } catch {
      return {};
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("crate.folderShortcuts", JSON.stringify(folderShortcuts));
    } catch {
      /* Shortcuts remain available for this session. */
    }
  }, [folderShortcuts]);
  const [sideScope, setSideScope] = useState("running"),
    [sideSort, setSideSort] = useState("source"),
    [sideFilter, setSideFilter] = useState("all"),
    [sideLimit, setSideLimit] = useState(80);
  const [sideTabs, setSideTabs] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("crate.sideTabs") || "[]");
      return [
        "running",
        ...(Array.isArray(saved)
          ? saved.filter(
              (v: unknown): v is string =>
                typeof v === "string" && v !== "running",
            )
          : []),
      ];
    } catch {
      return ["running"];
    }
  });
  const [recentSources, setRecentSources] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(
        localStorage.getItem("crate.recentSources") || "[]",
      );
      return Array.isArray(saved)
        ? saved.filter((v: unknown): v is string => typeof v === "string")
        : [];
    } catch {
      return [];
    }
  });
  const [sideTabMenu, setSideTabMenu] = useState<{
    kind: "open" | "remove";
    source?: string;
    x: number;
    y: number;
  } | null>(null);
  const [pendingList, setPendingList] = useState<{
    name: string;
    ids: string[];
  } | null>(null);
  useEffect(() => {
    try {
      localStorage.setItem("crate.sideTabs", JSON.stringify(sideTabs));
    } catch {
      /* Display state can stay in memory. */
    }
  }, [sideTabs]);
  useEffect(() => {
    try {
      localStorage.setItem(
        "crate.recentSources",
        JSON.stringify(recentSources),
      );
    } catch {
      /* Display state can stay in memory. */
    }
  }, [recentSources]);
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
  const loadedRealLibrary = useRef(false);
  const workspaceRef = useRef(workspace);
  workspaceRef.current = workspace;
  const preferenceQueue = useRef(Promise.resolve());
  const preferenceRevision = useRef(0);
  const playFraction = workspace.brief.playFraction ?? preferences.playFraction;
  const scoring = workspace.brief.scoring ?? preferences.scoring;
  const [history, setHistory] = useState<Workspace[]>([]),
    [exportFormat, setExportFormat] = useState("txt");
  const [exportCollectionId, setExportCollectionId] = useState("");
  const [exportedPath, setExportedPath] = useState("");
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
  function notify(message: string, filePath = "") {
    setToast(message);
    setExportedPath(filePath);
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
          loadedRealLibrary.current = true;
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
            unrestricted(
              data.workspace ||
                emptyWorkspace({ ...defaultPreferences, ...data.preferences }),
            ),
          );
          setSaveState("Loaded");
          setLaunchChooser(true);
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
    if (
      !ready ||
      launchChooser ||
      !window.crate ||
      demo ||
      !loadedRealLibrary.current ||
      (!library.activeLibraryId && library.libraries?.some((profile) => profile.hidden))
    ) return;
    const serial = ++currentSave.current;
    setSaveState("Saving…");
    saveQueue.current = saveQueue.current
      .catch(() => {})
      .then(async () => {
        try {
          const saved = await window.crate!.save(workspace, { createProject: hasSet(workspace) });
          if (saved.warning) notify(saved.warning);
          if (serial === currentSave.current)
            setSaveState(saved.warning
              ? "Set file needs attention"
              : `Auto saved at ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" })}`,
            );
        } catch (e) {
          setSaveState("Could not save");
          notify(err(e));
        }
      });
  }, [workspace, ready, launchChooser, demo, library.activeLibraryId, library.libraries]);
  useEffect(() => {
    window.crate?.setClosePrompt?.(ready && !demo && hasSet(workspace));
  }, [ready, demo, workspace]);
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
      const canonical = canonicalFolderPath(t.folder);
      const parts = canonical.split("/");
      if (canonical.startsWith("/") && !canonical.startsWith("//"))
        map.set("/", (map.get("/") || 0) + 1);
      for (let i = 1; i <= parts.length; i++) {
        const path = parts.slice(0, i).join("/");
        if (path && parts[i - 1]) map.set(path, (map.get(path) || 0) + 1);
      }
    }
    return [...map]
      .filter(([p]) => Boolean(p))
      .map(([path, count]) => ({ path, count }))
      .sort((a, b) => a.path.localeCompare(b.path));
  }, [tracks]);
  const collection = library.collections.find((c) => scope === `list:${c.id}`);
  const scopeTitle = sourceName(scope);
  const filtered = useMemo(() => {
    const groupIds = scope.startsWith("group:")
      ? groupTrackIds(library.collections, scope.slice(6))
      : null;
    const list = collection
      ? new Set(collection.trackIds)
      : groupIds
        ? new Set(groupIds)
        : null;
    const search = query.toLowerCase().trim();
    const orderedTracks =
      collection || groupIds
        ? (collection?.trackIds || groupIds || [])
            .map((id) => byId.get(id))
            .filter((t): t is Track => Boolean(t))
        : tracks;
    let rows = orderedTracks.filter((t) => {
      if (scope === "selected" && !selected.has(t.id)) return false;
      if (
        (scope.startsWith("list:") || scope.startsWith("group:")) &&
        !list?.has(t.id)
      )
        return false;
      if (
        scope.startsWith("folder:") &&
        !folderContains(t.folder, scope.slice(7))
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
    if (rule === "mustPlay" && next.has(id)) {
      markPriority([id]);
      return;
    }
    patch({
      [rule]: [...next],
      [other]: workspace[other].filter((t) => t !== id),
    });
  }
  function markPriority(ids: string[]) {
    const chosen = new Set(ids);
    change((current) => ({
      ...current,
      mustPlay: [...new Set([...current.mustPlay, ...ids])],
      banned: current.banned.filter((id) => !chosen.has(id)),
      plan: current.plan && {
        ...current.plan,
        cutSuggestions: current.plan.cutSuggestions?.filter(
          ({ trackId }) => !chosen.has(trackId),
        ),
      },
    }));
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
    const newIds = [...new Set(ids)].filter(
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
  function removeEntries(ids: string[], suggested = false) {
    const chosen = new Set(ids),
      before = workspace.draft;
    const next = before
      .filter((e) => !chosen.has(e.trackId))
      .map((entry, index, array) => {
        const oldIndex = before.findIndex((e) => e.trackId === entry.trackId);
        return {
          ...entry,
          anchor:
            entry.anchor?.kind === "position"
              ? { ...entry.anchor, value: String(index + 1) }
              : entry.anchor,
          transitionLocked: Boolean(
            entry.transitionLocked &&
            array[index + 1] &&
            before[oldIndex + 1]?.trackId === array[index + 1]?.trackId,
          ),
        };
      });
    patch(suggested
      ? { draft: next, selectedIds: next.map((entry) => entry.trackId) }
      : { draft: next });
    if (suggested) notify("Track removed. Generate to optimize the remaining set.");
    setSetSelection(
      (current) => new Set([...current].filter((id) => !chosen.has(id))),
    );
  }
  function bulkSet(ids: string[], action: SetBulkAction) {
    const chosen = new Set(ids);
    if (action === "remove") {
      removeEntries(ids);
      return;
    }
    if (action.startsWith("section:") && action !== "section:clear") {
      placeSelected(action.split(":")[1] as NonNullable<Entry["section"]>, ids);
      return;
    }
    if (action === "mustPlay") {
      markPriority(ids);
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
    const source = e.dataTransfer.getData("application/x-crate-source");
    if (source) {
      requestSourceAdd(source);
      return;
    }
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
  function validSource(source: string) {
    return (
      ["running", "all", "selected"].includes(source) ||
      library.collections.some((c) => source === `list:${c.id}`) ||
      folders.some((f) => source === `folder:${f.path}`) ||
      (source.startsWith("group:") &&
        library.collections.some((c) => {
          const group = canonicalGroup(c.group);
          const path = canonicalGroup(`${group}/${c.name}`);
          const target = canonicalGroup(source.slice(6));
          return (
            group === target ||
            group.startsWith(target + "/") ||
            (c.kind === "folder" &&
              (path === target || path.startsWith(target + "/")))
          );
        }))
    );
  }
  function sourceName(source: string) {
    if (source === "running") return "Running order";
    if (source === "all") return "All tracks";
    if (source === "selected") return "Selected pool";
    return (
      library.collections.find((c) => source === `list:${c.id}`)?.name ||
      leaf(source.slice(source.startsWith("group:") ? 6 : 7))
    );
  }
  function sourceTracks(source: string): Track[] {
    if (source === "running")
      return workspace.draft
        .map((e) => {
          const track = byId.get(e.trackId);
          return track
            ? { ...track, key: e.performanceKey || track.key }
            : undefined;
        })
        .filter((t): t is Track => Boolean(t));
    if (source === "selected") return tracks.filter((t) => selected.has(t.id));
    if (source.startsWith("folder:"))
      return tracks.filter((t) => folderContains(t.folder, source.slice(7)));
    if (source.startsWith("group:"))
      return groupTrackIds(library.collections, source.slice(6))
        .map((id) => byId.get(id))
        .filter((t): t is Track => Boolean(t));
    const collection = library.collections.find(
      (c) => source === `list:${c.id}`,
    );
    return collection
      ? collection.trackIds
          .map((id) => byId.get(id))
          .filter((t): t is Track => Boolean(t))
      : source === "all"
        ? tracks
        : [];
  }
  function rememberSource(source: string) {
    if (source !== "running")
      setRecentSources((current) =>
        [source, ...current.filter((s) => s !== source)].slice(0, 12),
      );
  }
  function openMainSource(source: string) {
    if (!validSource(source) || source === "running") return;
    setScope(source);
    setQuery("");
    setSort("source");
    setMetadataFilter("all");
    rememberSource(source);
  }
  const shortcutLibrary = demo ? null : library.activeLibraryId;
  function toggleFolderShortcut(source: string) {
    if (!shortcutLibrary || !source.startsWith("folder:") || !validSource(source))
      return;
    setFolderShortcuts((current) => {
      const shortcuts = current[shortcutLibrary] ?? [];
      return {
        ...current,
        [shortcutLibrary]: shortcuts.includes(source)
          ? shortcuts.filter((item) => item !== source)
          : [...shortcuts, source],
      };
    });
  }
  function openSideSource(source: string) {
    if (!validSource(source)) return;
    setSideTabs((current) =>
      current.includes(source) ? current : [...current, source],
    );
    setSideScope(source);
    setSideSort("source");
    setSideFilter("all");
    rememberSource(source);
  }
  function startSourceDrag(event: React.DragEvent, source: string) {
    event.dataTransfer.setData("application/x-crate-source", source);
    event.dataTransfer.effectAllowed = "copy";
  }
  function requestSourceAdd(source: string) {
    if (!validSource(source)) return;
    const ids = sourceTracks(source).map((t) => t.id);
    if (!ids.length) {
      notify("That list has no tracks to add.");
      return;
    }
    if (workspace.draft.length)
      setPendingList({ name: sourceName(source), ids });
    else add(ids);
  }
  const visibleSideScope = validSource(sideScope) ? sideScope : "running";

  const sideRows = sourceTracks(visibleSideScope).filter(
    (t) =>
      (sideFilter !== "cues" || t.cues.some((c) => c.type === "cue")) &&
      (sideFilter !== "missing" || !t.bpm || !t.key),
  );
  const sideTracks =
    sideSort === "source"
      ? sideRows
      : [...sideRows].sort((a, b) =>
          sideSort === "bpm"
            ? (a.bpm ?? Infinity) - (b.bpm ?? Infinity)
            : sideSort === "title"
              ? a.title.localeCompare(b.title)
              : a.artist.localeCompare(b.artist),
        );
  useEffect(() => setSideLimit(80), [sideScope, sideFilter, sideSort]);
  function changeVisibleSelection(ids: string[], value: boolean) {
    const next = new Set(selected);
    for (const id of ids) {
      if (value) next.add(id);
      else next.delete(id);
    }
    patch({ selectedIds: [...next] });
  }
  const availableSideTabs = [...new Set(["running", ...sideTabs])].filter(
    validSource,
  );
  const suggestedSources = [
    ...new Set([
      ...recentSources,
      ...library.collections.map((c) => `list:${c.id}`),
    ]),
  ]
    .filter(validSource)
    .slice(0, 10);
  function sideTabActions(): SelectionAction[] {
    if (sideTabMenu?.kind === "remove")
      return [
        {
          label: "Remove from side list",
          disabled: sideTabMenu.source === "running",
          onSelect: () => {
            const source = sideTabMenu.source;
            setSideTabs((current) => current.filter((s) => s !== source));
            if (sideScope === source) setSideScope("running");
          },
        },
      ];
    return ["running", ...suggestedSources.filter((s) => s !== "running")].map(
      (source) => ({
        label: sourceName(source),
        onSelect: () => openSideSource(source),
      }),
    );
  }
  const sideTabsBar = (
    <div className="side-list-tabs" role="tablist" aria-label="Side lists">
      {availableSideTabs.map((source) => (
        <button
          key={source}
          role="tab"
          aria-selected={visibleSideScope === source}
          title={sourceName(source)}
          onClick={() => openSideSource(source)}
          onContextMenu={(event) => {
            event.preventDefault();
            setSideTabMenu({
              kind: "remove",
              source,
              x: event.clientX,
              y: event.clientY,
            });
          }}
        >
          <span className="side-tab-dot" />
          {sourceName(source)}
        </button>
      ))}
      <button
        className="side-tab-open"
        aria-label="Open a side list"
        title="Open a recent list"
        onClick={(event) => {
          const r = event.currentTarget.getBoundingClientRect();
          setSideTabMenu({ kind: "open", x: r.left, y: r.top });
        }}
      >
        <MoreHorizontal size={17} />
      </button>
    </div>
  );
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
      ids.every((id) => must.has(id))
        ? {
            label: "Remove priority",
            onSelect: () => patch({
              mustPlay: workspace.mustPlay.filter((id) => !chosen.has(id)),
            }),
          }
        : {
            label: ids.length === 1 ? "Make priority track" : "Mark selected as priority",
            onSelect: () => markPriority(ids),
          },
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
      libraries: library.libraries,
      activeLibraryId: library.activeLibraryId,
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
  function databaseFormat(format: string) {
    return (
      (
        {
          VirtualDJ_Database: "VirtualDJ",
          DJ_PLAYLISTS: "Rekordbox",
          CSV: "CSV library",
        } as Record<string, string>
      )[format] || format
    );
  }
  async function switchDatabase(libraryId: string, hidden?: boolean) {
    if (!window.crate || switchingDatabase) return;
    setSwitchingDatabase(true);
    try {
      await saveQueue.current;
      const data = hidden === undefined
        ? await window.crate.switchLibrary(libraryId)
        : await window.crate.setLibraryHidden(libraryId, hidden);
      loadedRealLibrary.current = true;
      if (hidden !== undefined && (demo || data.activeLibraryId === library.activeLibraryId)) {
        setLibrary((current) => ({
          ...current,
          libraries: data.libraries,
          activeLibraryId: data.activeLibraryId,
        }));
        notify(hidden ? "Database hidden" : "Database restored");
        return;
      }
      player.stop();
      clearArtworkCache();
      setLibrary(data);
      setWorkspace(unrestricted(data.workspace || emptyWorkspace(preferences)));
      setDemo(false);
      setHistory([]);
      setScope("all");
      setQuery("");
      setSort("source");
      setMetadataFilter("all");
      setSideScope("running");
      setInspect(null);
      setLibraryMenu(null);
      if (!data.activeLibraryId) setSaveState("Choose a database");
      notify(hidden === undefined ? "Database switched" : hidden ? "Database hidden" : "Database restored");
    } catch (error) {
      notify(err(error));
    } finally {
      setSwitchingDatabase(false);
    }
  }
  async function leaveDemo() {
    if (!window.crate) {
      setDemo(false);
      setLibrary({ ...library, tracks: [], collections: [] });
      setWorkspace(emptyWorkspace(preferences));
      return;
    }
    try {
      await saveQueue.current;
      const data = await window.crate.load();
      loadedRealLibrary.current = true;
      setLibrary(data);
      setWorkspace(
        unrestricted(
          data.workspace ||
            emptyWorkspace({ ...defaultPreferences, ...data.preferences }),
        ),
      );
      setDemo(false);
      setHistory([]);
      setScope("all");
      setQuery("");
      setMetadataFilter("all");
      setSort("source");
      setSideScope("running");
      notify("Your database is back.");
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
          brief: {
            ...snapshot.brief,
            scoring,
            playFraction,
            explicitPolicy: "Any / unknown allowed",
          },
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
        brief: {
          ...snapshot.brief,
          scoring,
          playFraction,
          explicitPolicy: "Any / unknown allowed",
        },
        draft: result.entries,
        plan: {
          algorithm: result.algorithm!,
          score: result.score!,
          seconds: result.seconds!,
          notes: result.notes,
          cutSuggestions: result.cutSuggestions,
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
      const result = await window.crate.exportSet(
        workspace,
        exportFormat,
        exportCollectionId || undefined,
      );
      if (result.saved) {
        notify(`Exported ${leaf(result.path || "playlist")}`, result.path);
        setModal(null);
      }
    } catch (e) {
      notify(err(e));
    } finally {
      setBusy(false);
    }
  }
  function openExport() {
    const listId = collection?.trackIds.length ? collection.id : "";
    if (!workspace.draft.length && !listId) {
      notify("Add songs to the set or open a playlist to export.");
      return;
    }
    const candidate = workspace.draft.length ? "" : listId;
    setExportCollectionId(candidate);
    if (candidate && exportFormat === "json") setExportFormat("txt");
    setModal("export");
  }
  async function project(action: "new" | "save" | "saveAs" | "open") {
    if (
      !window.crate ||
      demo ||
      !loadedRealLibrary.current ||
      busy ||
      switchingDatabase
    )
      return;
    setBusy(true);
    try {
      await saveQueue.current;
      if (
        (action === "new" || action === "open") &&
        library.activeLibraryId &&
        hasSet(workspaceRef.current)
      ) {
        const saved = await window.crate.save(workspaceRef.current, {
          createProject: true,
          onlyUnbound: action === "open",
        });
        if (saved.warning) throw Error(saved.warning);
      }
      if (action === "new") {
        await window.crate.newProject();
        player.stop();
        setHistory([]);
        setSetSelection(new Set());
        setWorkspace(emptyWorkspace(preferences));
        setLaunchChooser(false);
        return true;
      }
      if (action === "open") {
        const result = await window.crate.openProject();
        if (!result) return false;
        const { projectPath, ...opened } = result;
        void projectPath;
        player.stop();
        setHistory([]);
        setSetSelection(new Set());
        setWorkspace(unrestricted(opened));
        setLaunchChooser(false);
        notify("Project opened.");
        return true;
      }
      const result = await window.crate.saveProject(
        workspaceRef.current,
        action === "saveAs",
      );
      if (result.saved)
        notify(`Saved ${leaf(result.path || "project")}`, result.path);
      return result.saved;
    } catch (e) {
      notify(err(e));
    } finally {
      setBusy(false);
    }
  }
  const commands = useRef<
    (command: "new" | "save" | "saveAs" | "open" | "export") => void
  >(() => {});
  commands.current = (command) => {
    if (command === "export") openExport();
    else void project(command);
  };
  useEffect(
    () => window.crate?.onCommand?.((command) => commands.current(command)),
    [],
  );
  const saveOnClose = useRef(() => Promise.resolve(false));
  saveOnClose.current = async () => Boolean(await project("save"));
  useEffect(() => window.crate?.onCloseRequest?.(() => saveOnClose.current()), []);
  useLayoutEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;
    const update = () => {
      const pane = shell.querySelector(".library-panes");
      if (pane) {
        setBrowserTop(
          Math.round(
            pane.getBoundingClientRect().top -
              shell.getBoundingClientRect().top,
          ),
        );
        setBrowserBottom(
          Math.round(
            shell.getBoundingClientRect().bottom -
              pane.getBoundingClientRect().bottom,
          ),
        );
      }
    };
    const observer = new ResizeObserver(update);
    observer.observe(shell);
    shell
      .querySelectorAll(
        ".workspace-header,.set-panel,.library-panes,.demo-return",
      )
      .forEach((element) => observer.observe(element));
    update();
    return () => observer.disconnect();
  }, [view, demo, player.track]);
  const databaseProfiles = library.libraries || [];
  const visibleDatabases = databaseProfiles.filter((profile) => !profile.hidden);
  const hiddenDatabases = databaseProfiles.filter((profile) => profile.hidden);
  const databaseLabel = (profile: (typeof databaseProfiles)[number]) =>
    `${databaseFormat(profile.format)} · ${profile.name}${databaseProfiles.filter((p) => p.name === profile.name && p.format === profile.format).length > 1 ? " · " + new Date(profile.importedAt).toLocaleTimeString() : ""}`;
  const cutSuggestions = (workspace.plan?.cutSuggestions || []).filter(
    ({ trackId }) => !must.has(trackId) && draftIds.has(trackId) && byId.has(trackId),
  );
  return (
    <div
      ref={shellRef}
      className={`app-shell compact-workspace ${view === "settings" ? "showing-settings" : ""} ${window.crate?.platform === "darwin" ? "on-mac" : ""}`}
      style={
        {
          "--folder-width": `${actualFolderWidth}px`,
          "--sideview-width": `${actualSideWidth}px`,
          "--browser-top": `${browserTop}px`,
          "--browser-bottom": `${browserBottom}px`,
        } as CSSProperties
      }
      inert={switchingDatabase || undefined}
    >
      <aside className="sidebar">
        <button
          className="database-switch"
          aria-label="Switch database"
          disabled={switchingDatabase}
          onClick={(event) => {
            const r = event.currentTarget.getBoundingClientRect();
            setShowHiddenDatabases(false);
            setDatabaseMenu({ x: r.left, y: r.bottom });
          }}
        >
          <Database size={15} />
          <span>
            {demo
              ? "Fictional demo"
              : library.report?.format
                ? library.report.sourcePath
                  ? `${databaseFormat(library.report.format)} · ${library.report.source}`
                  : databaseFormat(library.report.format)
                : "Choose database"}
          </span>
          <ChevronRight size={13} />
        </button>
        <div className="source-actions">
          <button
            className="button"
            onClick={() => {
              setView("workspace");
              setSideCollapsed(false);
              setTutorial(true);
            }}
          >
            <HelpCircle size={14} />
            Tutorial
          </button>
          <button
            className="icon"
            aria-label="Database health"
            onClick={() => setModal("report")}
          >
            <ShieldCheck size={15} />
          </button>
          <button
            className="button"
            aria-label="Import library"
            onClick={() => setModal("import")}
          >
            <Plus size={14} />
            Database import
          </button>
        </div>
        <button
          className={`nav-item ${scope === "all" ? "active" : ""}`}
          onClick={() => openMainSource("all")}
          draggable
          onDragStart={(e) => startSourceDrag(e, "all")}
        >
          <Library size={17} />
          All tracks<span>{tracks.length.toLocaleString()}</span>
        </button>
        <button
          className={`nav-item ${scope === "selected" ? "active" : ""}`}
          onClick={() => openMainSource("selected")}
          draggable
          onDragStart={(e) => startSourceDrag(e, "selected")}
        >
          <Check size={17} />
          Selected pool<span>{selected.size}</span>
        </button>
        <div className="source-tabs">
          <button
            className={sourceTab === "folders" ? "active" : ""}
            onClick={() => setSourceTab("folders")}
          >
            Folders
          </button>
          <button
            className={sourceTab === "lists" ? "active" : ""}
            onClick={() => setSourceTab("lists")}
          >
            Lists <span>{library.collections.length}</span>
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
          <SourceTree
            collections={library.collections}
            folders={folders}
            mode={sourceTab}
            query={sourceSearch}
            scope={scope}
            onOpen={openMainSource}
            onDragStart={startSourceDrag}
            shortcutScopes={
              shortcutLibrary ? folderShortcuts[shortcutLibrary] : undefined
            }
            onToggleShortcut={shortcutLibrary ? toggleFolderShortcut : undefined}
          />
        </div>
      </aside>
      {view === "workspace" && (
        <ResizeHandle
          label="Folder browser width"
          value={actualFolderWidth}
          min={220}
          max={maxFolders}
          onChange={setFolderWidth}
          onReset={() => setFolderWidth(285)}
          className="folder-resizer"
        />
      )}
      <main className={`main ${player.track ? "has-preview" : ""}`}>
        <div className="titlebar">
          <span className="compact-brand">
            <Layers3 size={17} />
            crate relay
          </span>
          <div>
            <span className="save-state" aria-live="polite">
              <Clock3 size={13} />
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
        {demo && (
          <div className="demo-return">
            <span>Fictional demo — your database is safe.</span>
            <button onClick={leaveDemo}>Return to my database</button>
          </div>
        )}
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
                <button className="button" onClick={() => project("new")}>
                  <Plus size={15} />
                  <span>New</span>
                </button>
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
                  <span>Save</span>
                </button>
                <button
                  className="button"
                  aria-label="Save As"
                  title="Save As…"
                  onClick={() => project("saveAs")}
                >
                  <MoreHorizontal size={16} />
                </button>
                <button
                  className="icon"
                  aria-label="Show Crate Relay folder"
                  title="Show Crate Relay folder"
                  onClick={() => window.crate?.filesFolder()}
                >
                  <Folder size={16} />
                </button>
                <button
                  className="button primary"
                  disabled={
                    !workspace.draft.length &&
                    !collection?.trackIds.length
                  }
                  onClick={openExport}
                >
                  <Download size={16} />
                  {workspace.draft.length ? "Export set" : "Export list"}
                </button>
              </div>
            </header>
            <div className="workspace-grid">
              <div className={cutSuggestions.length ? "set-area has-suggestions" : "set-area"}>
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
                  onRemove={(id) => removeEntries([id])}
                  onDrop={drop}
                  must={must}
                  onMust={(id) => toggleRule(id, "mustPlay")}
                  notify={notify}
                />
                <div className="set-health">
                  <span>
                    {missingMust
                      ? `${missingMust} priority ${missingMust === 1 ? "track missing" : "tracks missing"}`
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
                <footer className="set-generate-bar">
                  {" "}
                  <button
                    className={`button engine-button${workspace.plan ? " up-to-date" : ""}`}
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
              {cutSuggestions.length > 0 && (
                <HarmonySuggestions
                  suggestions={cutSuggestions}
                  byId={byId}
                  onKeep={(id) => markPriority([id])}
                  onRemove={(id) => removeEntries([id], true)}
                />
              )}
              </div>
              <div
                className={`library-panes has-side-library ${sideCollapsed ? "sideview-collapsed" : ""}`}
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
                  onSourceDrop={openMainSource}
                  onViewChange={(v) => displayPreference({ libraryView: v })}
                  onSelectAll={() => setVisibleSelection(true)}
                  onClearSelection={() => setVisibleSelection(false)}
                  onLoadMore={() => setLimit((v) => v + 100)}
                  extraTracks={otherMatches.slice(0, otherLimit)}
                  extraCount={otherMatches.length}
                  onLoadMoreExtra={() => setOtherLimit((v) => v + 30)}
                  showArtwork={preferences.showArtwork}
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
                {!sideCollapsed && (
                  <ResizeHandle
                    label="Sideview width"
                    value={actualSideWidth}
                    min={220}
                    max={maxSide}
                    onChange={setSideWidth}
                    reverse
                    onReset={() => setSideWidth(300)}
                  />
                )}
                {!sideCollapsed && (
                  <LibraryPane
                    title="Sideview"
                    hideHeading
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
                    query=""
                    onQueryChange={() => {}}
                    hideSearch
                    sort={sideSort}
                    onSortChange={setSideSort}
                    metadataFilter={sideFilter}
                    onMetadataFilterChange={setSideFilter}
                    onSourceDrop={openSideSource}
                    onViewChange={(v) =>
                      displayPreference({ sideLibraryView: v })
                    }
                    tabs={sideTabsBar}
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
                  />
                )}
                <button
                  className="sideview-toggle"
                  aria-expanded={!sideCollapsed}
                  aria-label={
                    sideCollapsed ? "Expand Sideview" : "Collapse Sideview"
                  }
                  onClick={() => setSideCollapsed((v) => !v)}
                >
                  Sideview
                </button>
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

        {databaseMenu && (
          <SelectionMenu
            title="Databases"
            x={databaseMenu.x}
            y={databaseMenu.y}
            onClose={() => setDatabaseMenu(null)}
            actions={[
              ...visibleDatabases.map((profile) => ({
                id: profile.id,
                label: databaseLabel(profile),
                onSelect: () => switchDatabase(profile.id),
                disabled: !demo && profile.id === library.activeLibraryId,
                secondary: {
                  label: "Hide database",
                  onSelect: () => switchDatabase(profile.id, true),
                },
              })),
              ...(hiddenDatabases.length ? [{
                label: `Hidden databases (${hiddenDatabases.length})`,
                onSelect: () => setShowHiddenDatabases(!showHiddenDatabases),
                keepOpen: true,
                expanded: showHiddenDatabases,
              }] : []),
              ...(showHiddenDatabases ? hiddenDatabases.map((profile) => ({
                id: profile.id,
                label: `Restore ${databaseLabel(profile)}`,
                onSelect: () => switchDatabase(profile.id, false),
              })) : []),
              {
                label: "Import another database",
                onSelect: () => setModal("import"),
              },
              ...(demo
                ? [
                    {
                      label: "Return to my database",
                      onSelect: () => leaveDemo(),
                    },
                  ]
                : []),
            ]}
          />
        )}
        {sideTabMenu && (
          <SelectionMenu
            title={
              sideTabMenu.kind === "open" ? "Open a side list" : "Side list tab"
            }
            x={sideTabMenu.x}
            y={sideTabMenu.y}
            actions={sideTabActions()}
            onClose={() => setSideTabMenu(null)}
          />
        )}
        {pendingList && (
          <Modal
            title="Add full list to set?"
            onClose={() => setPendingList(null)}
          >
            <p>
              Add the full “{pendingList.name}” list to the existing set? Tracks
              already in the set or excluded will be skipped.
            </p>
            <div className="modal-actions">
              <button className="button" onClick={() => setPendingList(null)}>
                Cancel
              </button>
              <button
                className="button primary"
                onClick={() => {
                  add(pendingList.ids);
                  setPendingList(null);
                }}
              >
                Add full list
              </button>
            </div>
          </Modal>
        )}
      </main>
      {toast && (
        <div className="toast" role="status">
          <Check size={16} />
          {toast}
          {exportedPath && (
            <button
              className="button"
              onClick={() => window.crate?.revealFile(exportedPath)}
            >
              Show file
            </button>
          )}
          <button
            className="icon"
            aria-label="Dismiss message"
            onClick={() => setToast("")}
          >
            <X size={14} />
          </button>
        </div>
      )}
      {launchChooser && (
        <Modal title="Open a set" onClose={() => setLaunchChooser(false)}>
          <div className="modal-actions launch-actions">
            <button className="button" disabled={busy} onClick={() => project("open")}>
              <FolderOpen size={16} /> Open existing set
            </button>
            <button className="button" disabled={busy} onClick={() => project("new")}>
              <Plus size={16} /> New set
            </button>
            {hasSet(workspace) && (
              <button className="button primary" disabled={busy} onClick={() => setLaunchChooser(false)}>
                Resume autosaved set
              </button>
            )}
          </div>
        </Modal>
      )}
      {modal === "import" && (
        <ImportDialog
          onClose={() => setModal(null)}
          hasLibrary={tracks.length > 0}
          beforeImport={() => saveQueue.current}
          onImported={(data) => {
            loadedRealLibrary.current = true;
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
        <Modal title="Export playlist" onClose={() => setModal(null)}>
          <div className="modal-body">
            <fieldset className="export-fields">
              <legend>Playlist</legend>
              {workspace.draft.length > 0 && (
                <label className="export-source">
                  <input
                    type="radio"
                    name="export-source"
                    checked={!exportCollectionId}
                    disabled={busy}
                    onChange={() => setExportCollectionId("")}
                  />
                  <span>Current set</span>
                  <small>{workspace.draft.length} tracks</small>
                </label>
              )}
              {collection && collection.trackIds.length > 0 && (
                <label className="export-source">
                  <input
                    type="radio"
                    name="export-source"
                    checked={exportCollectionId === collection.id}
                    disabled={busy}
                    onChange={() => {
                      setExportCollectionId(collection.id);
                      if (exportFormat === "json") setExportFormat("txt");
                    }}
                  />
                  <span>{collection.name}</span>
                  <small>{collection.trackIds.length} tracks</small>
                </label>
              )}
            </fieldset>
            <fieldset className="export-fields">
              <legend>File format</legend>
              {[
                ["txt", "Numbered text list", "txt"],
                ["csv", "CSV track list", "csv"],
                ["m3u8", "Universal playlist", "m3u8"],
                ["rekordbox", "Rekordbox / CDJ handoff", "xml"],
                ["vdjfolder", "VirtualDJ list", "vdjfolder"],
                ["crate", "Serato crate", "crate"],
                ["json", "Crate Relay project", "json"],
              ]
                .filter(([value]) => value !== "json" || !exportCollectionId)
                .map(([value, title, extension]) => (
                  <label
                    className={`export-option ${exportFormat === value ? "active" : ""}`}
                    key={value}
                  >
                    <input
                      type="radio"
                      name="format"
                      checked={exportFormat === value}
                      disabled={busy}
                      onChange={() => setExportFormat(value)}
                    />
                    <strong>{title}</strong>
                    <span className="tag">.{extension}</span>
                  </label>
                ))}
            </fieldset>
          </div>
          <footer>
            <button
              className="button primary"
              disabled={
                busy || demo || (!exportCollectionId && !workspace.draft.length)
              }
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

                {library.report.notes.length > 0 && (
                  <details className="health-notes">
                    <summary>Import details</summary>
                    {library.report.notes.map((n, i) => (
                      <p className="notice" key={i}>
                        {n}
                      </p>
                    ))}
                  </details>
                )}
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
            <span />
            <button className="button primary" onClick={() => setModal(null)}>
              Done
            </button>
          </footer>
        </Modal>
      )}
      {tutorial && (
        <Tutorial
          onClose={() => setTutorial(false)}
          onDemo={() => {
            loadDemo();
            setTutorial(false);
          }}
        />
      )}
    </div>
  );
}
