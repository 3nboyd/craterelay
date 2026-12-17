import { useEffect, useRef, useState } from "react";
import type { MouseEvent, ReactNode } from "react";
import { ArrowDownWideNarrow, Filter, LayoutGrid, Search } from "lucide-react";
import type { Track } from "./types";
import type { KeyNotation } from "./keys";
import { LibraryTrackRow } from "./LibraryTrackRow";
import { IconMenu } from "./IconMenu";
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
  onViewChange?: (view: LibraryView) => void;
  hideSearch?: boolean;
  hideHeading?: boolean;
  onSourceDrop?: (source: string) => void;
  tabs?: ReactNode;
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
  onViewChange,
  hideSearch = false,
  hideHeading = false,
  onSourceDrop,
  tabs,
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
  const [sourceDrag, setSourceDrag] = useState(false);
  useEffect(() => {
    const clearSourceDrag = () => setSourceDrag(false);
    document.addEventListener("dragend", clearSourceDrag, true);
    return () => document.removeEventListener("dragend", clearSourceDrag, true);
  }, []);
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
    <section
      className={`library-pane library-pane-${view} ${sourceDrag ? "source-drop-active" : ""}`}
      aria-label={title}
      onDragEnter={(event) => {
        if (
          onSourceDrop &&
          event.dataTransfer.types.includes("application/x-crate-source")
        )
          setSourceDrag(true);
      }}
      onDragLeave={(event) => {
        if (
          !(event.relatedTarget instanceof Node) ||
          !event.currentTarget.contains(event.relatedTarget)
        )
          setSourceDrag(false);
      }}
      onDragOver={(event) => {
        if (
          onSourceDrop &&
          event.dataTransfer.types.includes("application/x-crate-source")
        )
          event.preventDefault();
      }}
      onDrop={(event) => {
        setSourceDrag(false);
        if (
          !onSourceDrop ||
          !event.dataTransfer.types.includes("application/x-crate-source")
        )
          return;
        event.preventDefault();
        event.stopPropagation();
        const source = event.dataTransfer.getData("application/x-crate-source");
        if (source) onSourceDrop(source);
      }}
    >
      {!hideHeading && (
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
      )}
      <div
        className={`library-pane-tools ${hideSearch ? "without-search" : ""}`}
      >
        {!hideSearch && (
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
        )}
        <IconMenu
          label={`Sort ${title}`}
          icon={<ArrowDownWideNarrow size={15} />}
          value={sort}
          onChange={onSortChange}
          options={[
            { value: "source", label: "Source order" },
            { value: "title", label: "Title" },
            { value: "artist", label: "Artist" },
            { value: "bpm", label: "BPM" },
          ]}
        />
        <IconMenu
          label={`Filter ${title}`}
          icon={<Filter size={15} />}
          value={metadataFilter}
          onChange={onMetadataFilterChange}
          active={metadataFilter !== "all"}
          options={[
            { value: "all", label: "All tracks" },
            { value: "cues", label: "With cues" },
            { value: "missing", label: "Missing BPM / key" },
          ]}
        />
        {onViewChange && (
          <IconMenu
            label={`View ${title}`}
            icon={<LayoutGrid size={15} />}
            value={view}
            onChange={onViewChange}
            options={[
              { value: "tiles", label: "Squares" },
              { value: "rows", label: "Rows" },
              { value: "double", label: "Double" },
            ]}
          />
        )}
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
      {tabs && <div className="library-pane-tabs">{tabs}</div>}
      {footer && <footer className="library-pane-footer">{footer}</footer>}
    </section>
  );
}
