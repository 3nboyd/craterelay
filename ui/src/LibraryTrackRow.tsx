import { Ban, Check, Flag, Pause, Pin, Play, Plus } from "lucide-react";
import type { Track } from "./types";
export function LibraryTrackRow({
  track: t,
  selected,
  inDraft,
  must,
  banned,
  playing,
  anchored,
  showFolder,
  onSelect,
  onInspect,
  onPreview,
  onAdd,
  onPin,
}: {
  track: Track;
  selected: boolean;
  inDraft: boolean;
  must: boolean;
  banned: boolean;
  playing: boolean;
  anchored: boolean;
  showFolder?: boolean;
  onSelect: () => void;
  onInspect: () => void;
  onPreview: () => void;
  onAdd: () => void;
  onPin: () => void;
}) {
  return (
    <div
      className={`track-row ${selected ? "selected" : ""}`}
      data-track-id={t.id}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("application/x-crate-track", t.id);
        e.dataTransfer.effectAllowed = "copyMove";
      }}
    >
      <input
        type="checkbox"
        aria-label={`Select ${t.title}`}
        checked={selected}
        onChange={onSelect}
      />
      <button
        className={`track-play ${playing ? "playing" : ""}`}
        aria-label={`${playing ? "Pause" : "Preview"} ${t.title}`}
        title="Preview"
        onClick={onPreview}
      >
        {playing ? (
          <Pause size={17} fill="currentColor" />
        ) : (
          <Play size={17} fill="currentColor" />
        )}
      </button>
      <button className="track-info" onClick={onInspect}>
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
      </button>
      <span className="bpm">{t.bpm ? Number(t.bpm.toFixed(1)) : "—"}</span>
      <span className="key-pill">{t.key || "—"}</span>
      <button
        className={`icon library-pin ${anchored ? "enabled" : ""}`}
        aria-label={`${anchored ? "Unpin" : "Add anchor for"} ${t.title}`}
        title={anchored ? "Unpin" : "Add as anchor"}
        disabled={banned}
        onClick={onPin}
      >
        <Pin size={15} />
      </button>
      <button
        className="icon add-track"
        aria-label={`Add ${t.title} to set`}
        disabled={inDraft || banned}
        onClick={onAdd}
      >
        {inDraft ? <Check size={15} /> : <Plus size={15} />}
      </button>
    </div>
  );
}
