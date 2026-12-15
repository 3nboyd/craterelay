import { useEffect, useRef } from "react";
import type { MouseEvent, ReactNode } from "react";
import { Search } from "lucide-react";
import type { Track } from "./types";
import type { KeyNotation } from "./keys";
import { LibraryTrackRow } from "./LibraryTrackRow";
import "./LibraryPane.css";

const emptySet: ReadonlySet<string> = new Set();
export type LibraryView = "tiles" | "rows" | "double";
export type LibraryPaneProps = {
  title: string;
  tracks: Track[];
  view: LibraryView;
  selectedIds: ReadonlySet<string>;
  draftIds?: ReadonlySet<string>;
  mustIds?: ReadonlySet<string>;
  bannedIds?: ReadonlySet<string>;
  anchoredIds?: ReadonlySet<string>;
  playingId?: string | null;
  keyNotation: KeyNotation;
  onToggleKeyNotation: () => void;
  onSelect: (
    id: string,
    event: MouseEvent<HTMLElement>,
    orderedIds: string[],
  ) => void;
  onContextMenu: (event: MouseEvent<HTMLElement>, trackId: string) => void;
  onPreview: (track: Track) => void;
  onInspect: (track: Track) => void;
  onAdd: (id: string) => void;
  onPin: (id: string) => void;
  query: string;
  onQueryChange: (value: string) => void;
  sort: string;
  onSortChange: (value: string) => void;
  metadataFilter: string;
  onMetadataFilterChange: (value: string) => void;
  sourcePicker?: ReactNode;
  toolbar?: ReactNode;
  showArtwork?: boolean;
  showFolder?: boolean;
  totalCount?: number;
  onSelectAll?: () => void;
  onClearSelection?: () => void;
  onLoadMore?: () => void;
  extraTracks?: Track[];
  extraCount?: number;
  onLoadMoreExtra?: () => void;
  emptyContent?: ReactNode;
  footer?: ReactNode;
  onImport?: () => void;
};
export function LibraryPane({
  title,
  tracks,
  view,
  selectedIds,
  draftIds = emptySet,
  mustIds = emptySet,
  bannedIds = emptySet,
  anchoredIds = emptySet,
  playingId,
  keyNotation,
  onToggleKeyNotation,
  onSelect,
  onContextMenu,
  onPreview,
  onInspect,
  onAdd,
  onPin,
  query,
  onQueryChange,
  sort,
  onSortChange,
  metadataFilter,
  onMetadataFilterChange,
  sourcePicker,
  toolbar,
  showArtwork = true,
  showFolder = false,
  totalCount = tracks.length,
  onSelectAll,
  onClearSelection,
  onLoadMore,
  extraTracks = [],
  extraCount = extraTracks.length,
  onLoadMoreExtra,
  emptyContent,
  footer,
  onImport,
}: LibraryPaneProps) {
  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 0;
  }, [title, query, sort, metadataFilter]);
  const orderedIds = [
    ...new Set([...tracks, ...extraTracks].map((track) => track.id)),
  ];
  const dragIds = [
    ...orderedIds.filter((id) => selectedIds.has(id)),
    ...[...selectedIds].filter((id) => !orderedIds.includes(id)),
  ];
  function row(track: Track, folder = showFolder) {
    return (
      <LibraryTrackRow
        key={track.id}
        track={track}
        view={view}
        selected={selectedIds.has(track.id)}
        inDraft={draftIds.has(track.id)}
        must={mustIds.has(track.id)}
        banned={bannedIds.has(track.id)}
        anchored={anchoredIds.has(track.id)}
        playing={playingId === track.id}
        showArtwork={showArtwork}
        showFolder={folder}
        keyNotation={keyNotation}
        onToggleKeyNotation={onToggleKeyNotation}
        dragIds={dragIds}
        onSelect={(event) => onSelect(track.id, event, orderedIds)}
        onContextMenu={onContextMenu}
        onPreview={() => onPreview(track)}
        onInspect={() => onInspect(track)}
        onAdd={() => onAdd(track.id)}
        onPin={() => onPin(track.id)}
      />
    );
  }
  return (
    <section className={`library-pane library-pane-${view}`} aria-label={title}>
      <header className="library-pane-header">
        <h2>{title}</h2>
        <div className="library-pane-toolbar">
          {toolbar}
          {onImport && (
            <button className="button" onClick={onImport}>
              Import
            </button>
          )}
        </div>
      </header>
      {sourcePicker && (
        <div className="library-pane-source">{sourcePicker}</div>
      )}
      <div className="library-pane-tools">
        <label className="library-pane-search">
          <Search size={15} />
          <input
            aria-label={`Search ${title}`}
            placeholder="Search tracks"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
          />
          {query && (
            <button
              aria-label={`Clear search ${title}`}
              onClick={() => onQueryChange("")}
            >
              ×
            </button>
          )}
        </label>
        <select
          aria-label={`Sort ${title}`}
          value={sort}
          onChange={(event) => onSortChange(event.target.value)}
        >
          <option value="source">Source order</option>
          <option value="title">Title</option>
          <option value="artist">Artist</option>
          <option value="bpm">BPM</option>
        </select>
        <select
          aria-label={`Filter ${title}`}
          value={metadataFilter}
          onChange={(event) => onMetadataFilterChange(event.target.value)}
        >
          <option value="all">All tracks</option>
          <option value="cues">With cues</option>
          <option value="missing">Missing BPM / key</option>
        </select>
      </div>
      <div className="library-pane-selection">
        <span>
          {totalCount.toLocaleString()} tracks
          {selectedIds.size > 0 && ` · ${selectedIds.size} selected`}
        </span>
        <div>
          {onSelectAll && (
            <button
              onClick={onSelectAll}
              aria-label={`Select all ${title} (${totalCount})`}
            >
              Select all
            </button>
          )}
          {onClearSelection && (
            <button onClick={onClearSelection}>Deselect shown</button>
          )}
        </div>
      </div>
      <div className="library-pane-scroll" ref={scroll}>
        {!tracks.length &&
          (emptyContent || (
            <div className="library-pane-empty">
              {query ? "No tracks match this search." : "No tracks here yet."}
            </div>
          ))}
        <div
          className={`library-pane-tracks library-view-${view}`}
          role="listbox"
          aria-label={`${title} tracks`}
          aria-multiselectable="true"
        >
          {tracks.map((track) => row(track))}
        </div>
        {onLoadMore && tracks.length < totalCount && (
          <button className="library-pane-more button" onClick={onLoadMore}>
            Show more ({totalCount - tracks.length})
          </button>
        )}
        {extraTracks.length > 0 && (
          <section className="library-pane-extra">
            <h3>
              Other folders <small>{extraCount} tracks</small>
            </h3>
            <div
              className={`library-pane-tracks library-view-${view}`}
              role="listbox"
              aria-label={`${title} other folders`}
              aria-multiselectable="true"
            >
              {extraTracks.map((track) => row(track, true))}
            </div>
            {onLoadMoreExtra && extraTracks.length < extraCount && (
              <button
                className="library-pane-more button"
                onClick={onLoadMoreExtra}
              >
                Show more from other folders
              </button>
            )}
          </section>
        )}
      </div>
      {footer && <footer className="library-pane-footer">{footer}</footer>}
    </section>
  );
}
