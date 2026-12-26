export type Cue = {
  type: string;
  position: number | null;
  number: string | null;
  name: string;
  color?: string;
  raw: Record<string, string>;
};
export type Track = {
  id: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  bpm: number | null;
  key: string;
  duration: number | null;
  rating: number | null;
  playCount: number | null;
  explicitness: string;
  cues: Cue[];
  path: string;
  originalPath: string;
  folder: string;
  source: string;
  warnings: string[];
  raw: Record<string, unknown>;
};
export type Collection = {
  id: string;
  name: string;
  group: string;
  trackIds: string[];
  kind: string;
};
export type Anchor = {
  kind: "position" | "elapsed" | "progress";
  value: string;
  toleranceSeconds?: number;
};
export type TransitionInfo = {
  actIndex?: number;
  cost: number;
  semitones: number;
  performanceKey: string;
  bpmChangePercent: number | null;
  tempoRatio: number;
  keyRelation: string;
  tempoCost: number;
  keyCost: number;
  sectionCost?: number;
  shiftCost?: number;
  trackId: string;
  fitScore?: number | null;
  startSeconds: number;
};
export type CutSuggestion = { trackId: string; improvement: number };
export type PlanSummary = {
  cutSuggestions?: CutSuggestion[];
  algorithm: string;
  score: number;
  seconds: number;
  notes: string[];
  stats: {
    states: number;
    edgesScored: number;
    backtracks: number;
    improvements?: number;
    optimizationChecks?: number;
  };
};
export type PlanResult = {
  cutSuggestions?: CutSuggestion[];
  status: "ok" | "no_solution" | "search_limit";
  message?: string;
  entries?: Entry[];
  notes: string[];
  algorithm?: string;
  score?: number;
  seconds?: number;
  stats: {
    states: number;
    edgesScored: number;
    backtracks: number;
    improvements?: number;
    optimizationChecks?: number;
  };
};
export type Entry = {
  trackId: string;
  semitones?: number;
  performanceKey?: string;
  transitionInfo?: TransitionInfo;
  locked: boolean;
  transitionLocked: boolean;
  anchor?: Anchor;
  section?: "start" | "middle" | "end";
  breakAfter?: boolean;
};
export type Brief = {
  mode: "all";
  artistSpacing: number;
  explicitPolicy: string;
  keyLock: boolean;
  allowSemitoneShift: boolean;
  scoring?: TransitionScoring;
  playFraction?: number;
};
export type TransitionScoring = {
  tempoWeight: number;
  keyWeight: number;
};
export const defaultScoring: TransitionScoring = {
  tempoWeight: 1,
  keyWeight: 1,
};
export type Preferences = {
  keyNotation: "standard" | "camelot";
  libraryView: "tiles" | "rows" | "double";
  sideLibraryView: "tiles" | "rows" | "double";
  sideLibraryOpen: boolean;
  showArtwork: boolean;
  scoring: TransitionScoring;
  playFraction: number;
  previewStart: "middle" | "beginning";
  defaultExport: "txt" | "m3u8" | "vdjfolder" | "json";
};
export const defaultPreferences: Preferences = {
  keyNotation: "standard",
  libraryView: "double",
  sideLibraryView: "rows",
  sideLibraryOpen: false,
  showArtwork: true,
  scoring: defaultScoring,
  playFraction: 0.75,
  previewStart: "middle",
  defaultExport: "txt",
};
export type Workspace = {
  version: 2;
  name: string;
  draft: Entry[];
  selectedIds: string[];
  mustPlay: string[];
  banned: string[];
  brief: Brief;
  plan?: PlanSummary;
};
export type Report = {
  source: string;
  sourcePath?: string;
  snapshotPath?: string;
  format: string;
  tracks: number;
  lists: number;
  cues: number;
  unknownBpm: number;
  unknownKey: number;
  notes: string[];
  mediaChecked: boolean;
  pathMappings: { from: string; to: string }[];
};
export type DatabaseProfile = {
  id: string;
  name: string;
  format: string;
  importedAt: string;
  hidden?: boolean;
};
export type Library = {
  libraries?: DatabaseProfile[];
  activeLibraryId?: string | null;
  tracks: Track[];
  collections: Collection[];
  workspace: Workspace | null;
  preferences?: Preferences;
  report: Report | null;
  engine: { implemented: boolean; version: null | string };
};
export type PreviewSource = {
  available: boolean;
  url?: string;
  path: string;
  message?: string;
};
export type Bridge = {
  platform?: string;
  onCommand?: (
    callback: (command: "new" | "open" | "save" | "saveAs" | "export") => void,
  ) => () => void;
  newProject: () => Promise<void>;
  setClosePrompt: (enabled: boolean) => void;
  onCloseRequest: (callback: () => Promise<boolean>) => () => void;
  filesFolder: () => Promise<void>;
  revealFile: (file: string) => Promise<void>;
  artwork: (trackId: string) => Promise<string | null>;
  preferences: (preferences: Preferences) => Promise<Preferences>;
  preview: (trackId: string) => Promise<PreviewSource>;
  locateAudio: (trackId: string) => Promise<PreviewSource | null>;
  load: () => Promise<Library>;
  save: (
    workspace: Workspace,
    options?: { createProject?: boolean; onlyUnbound?: boolean },
  ) => Promise<{ saved: boolean; projectPath?: string; warning?: string }>;
  selectDatabase: () => Promise<string | null>;
  selectLists: () => Promise<string | null>;
  selectLibraryFolder: () => Promise<string | null>;
  discoverLibraries: (
    folder: string,
  ) => Promise<{ name: string; path: string; format: string }[]>;
  switchLibrary: (libraryId: string) => Promise<Library>;
  setLibraryHidden: (libraryId: string, hidden: boolean) => Promise<Library>;
  importLibrary: (options: {
    filePath: string;
    listsPath?: string;
    sourceLabel?: string;
    pathMappings: { from: string; to: string }[];
  }) => Promise<Library>;
  exportSet: (
    workspace: Workspace,
    format: string,
    collectionId?: string,
  ) => Promise<{ saved: boolean; path?: string }>;
  saveProject: (
    workspace: Workspace,
    saveAs?: boolean,
  ) => Promise<{ saved: boolean; path?: string }>;
  openProject: () => Promise<(Workspace & { projectPath?: string }) | null>;
  generate: (request: {
    workspace: Workspace;
    poolIds: string[];
  }) => Promise<PlanResult>;
};
declare global {
  interface Window {
    crate?: Bridge;
  }
}
export const emptyWorkspace = (
  preferences: Preferences = defaultPreferences,
): Workspace => ({
  version: 2,
  name: "Untitled set",
  draft: [],
  selectedIds: [],
  mustPlay: [],
  banned: [],
  brief: {
    mode: "all",
    artistSpacing: 0,
    explicitPolicy: "Any / unknown allowed",
    keyLock: true,
    allowSemitoneShift: false,
    scoring: { ...preferences.scoring },
    playFraction: preferences.playFraction,
  },
});
export const duration = (seconds: number | null) =>
  seconds === null
    ? "—"
    : `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
