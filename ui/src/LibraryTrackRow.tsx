import type { MouseEvent } from "react";
import { Ban, Check, Flag, Pause, Pin, Play, Plus } from "lucide-react";
import type { Track } from "./types";
import type { KeyNotation } from "./keys";
import { KeyBadge } from "./KeyBadge";
import { Artwork } from "./Artwork";
export function LibraryTrackRow({
  track: t,
  selected,
  inDraft,
  must,
  banned,
  playing,
  anchored,
  showFolder,
  showArtwork = true,
  view = "double",
  keyNotation = "standard",
  dragIds,
  onSelect,
  onInspect,
  onPreview,
  onAdd,
  onPin,
  onContextMenu,
  onToggleKeyNotation,
}: {
  track: Track;
  selected: boolean;
  inDraft: boolean;
  must: boolean;
  banned: boolean;
  playing: boolean;
  anchored: boolean;
  showFolder?: boolean;
  showArtwork?: boolean;
  view?: "tiles" | "rows" | "double";
  keyNotation?: KeyNotation;
  dragIds?: string[];
  onSelect: (event: MouseEvent<HTMLElement>) => void;
  onInspect: () => void;
  onPreview: () => void;
  onAdd: () => void;
  onPin: () => void;
  onContextMenu?: (event: MouseEvent<HTMLElement>, id: string) => void;
  onToggleKeyNotation?: () => void;
}) {
  return (
    <div
      className={`track-row library-track library-track-${view} ${selected ? "selected" : ""}`}
      data-track-id={t.id}
      draggable
      tabIndex={0}
      role="option"
      aria-selected={selected}
      aria-label={`${t.title} by ${t.artist || "Unknown artist"}`}
      onClick={onSelect}
      onDoubleClick={(event) => {
        if (
          !(event.target instanceof Element) ||
          !event.target.closest("button,input")
        )
          onInspect();
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter") onInspect();
        if (event.key === " ") {
          event.preventDefault();
          event.currentTarget.click();
        }
      }}
      onContextMenu={(event) => {
        if (onContextMenu) {
          event.preventDefault();
          onContextMenu(event, t.id);
        }
      }}
      onDragStart={(event) => {
        const ids = selected && dragIds?.length ? dragIds : [t.id];
        event.dataTransfer.setData("application/x-crate-track", t.id);
        event.dataTransfer.setData(
          "application/x-crate-tracks",
          JSON.stringify(ids),
        );
        event.dataTransfer.effectAllowed = "copyMove";
      }}
    >
      {view === "tiles" && showArtwork && (
        <div className="library-tile-art">
          <Artwork track={t} />
        </div>
      )}
      <input
        className="library-track-select"
        type="checkbox"
        aria-label={`Select ${t.title}`}
        checked={selected}
        onChange={() => {}}
        onClick={(event) => {
          event.stopPropagation();
          onSelect(event);
        }}
      />
      <button
        className={`track-play ${playing ? "playing" : ""}`}
        aria-label={`${playing ? "Pause" : "Preview"} ${t.title}`}
        title="Preview"
        onClick={(event) => {
          event.stopPropagation();
          onPreview();
        }}
      >
        {playing ? (
          <Pause size={16} fill="currentColor" />
        ) : (
          <Play size={16} fill="currentColor" />
        )}
      </button>
      <span
        className="track-info"
        title={`${t.title} · ${t.artist || "Unknown artist"}`}
      >
        <span>
          <strong>{t.title}</strong>
          <small>
            {t.artist || "Unknown artist"}{" "}
            {must && <Flag className="inline-flag" size={11} />}{" "}
            {banned && <Ban className="inline-ban" size={11} />}
          </small>
          {showFolder && (
            <small className="result-folder" title={t.folder}>
              {t.folder.split("/").slice(-2).join(" / ")}
            </small>
          )}
        </span>
      </span>
      <span className="bpm">{t.bpm ? Number(t.bpm.toFixed(1)) : "—"}</span>
      <KeyBadge
        value={t.key}
        notation={keyNotation}
        onToggle={onToggleKeyNotation}
      />
      <button
        className={`icon library-pin ${anchored ? "enabled" : ""}`}
        aria-label={`${anchored ? "Unpin" : "Add anchor for"} ${t.title}`}
        title={anchored ? "Unpin" : "Add as anchor"}
        disabled={banned}
        onClick={(event) => {
          event.stopPropagation();
          onPin();
        }}
      >
        <Pin size={14} />
      </button>
      <button
        className="icon add-track"
        aria-label={`Add ${t.title} to set`}
        disabled={inDraft || banned}
        onClick={(event) => {
          event.stopPropagation();
          onAdd();
        }}
      >
        {inDraft ? <Check size={15} /> : <Plus size={15} />}
      </button>
    </div>
  );
}
