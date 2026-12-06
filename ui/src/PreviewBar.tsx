import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  X,
  FolderOpen,
  LoaderCircle,
} from "lucide-react";
import { duration } from "./types";
import type { usePreview } from "./usePreview";
export function PreviewBar({
  player,
}: {
  player: ReturnType<typeof usePreview>;
}) {
  const t = player.track;
  if (!t) return null;
  return (
    <section className="preview-bar" aria-label="Audio preview">
      <button
        className="preview-main"
        aria-label={player.playing ? "Pause preview" : "Play preview"}
        onClick={() => player.toggle(t)}
        disabled={player.loading || Boolean(player.error)}
      >
        {player.loading ? (
          <LoaderCircle className="spinning" size={23} />
        ) : player.playing ? (
          <Pause size={23} fill="currentColor" />
        ) : (
          <Play size={23} fill="currentColor" />
        )}
      </button>
      <div className="preview-title">
        <strong>{t.title}</strong>
        <span>{player.error || t.artist || "Unknown artist"}</span>
      </div>
      {player.error ? (
        <button className="button" onClick={player.locate}>
          <FolderOpen size={17} />
          Locate file
        </button>
      ) : (
        <>
          <button
            className="icon"
            aria-label="Back 15 seconds"
            onClick={() => player.seek(player.position - 15)}
          >
            <SkipBack size={18} />
          </button>
          <div className="preview-seek">
            <input
              type="range"
              aria-label="Preview position"
              min={0}
              max={player.length || 1}
              step="0.1"
              value={player.position}
              onChange={(e) => player.seek(Number(e.target.value))}
            />
            <span>
              {duration(player.position)} / {duration(player.length)}
            </span>
          </div>
          <button
            className="icon"
            aria-label="Forward 15 seconds"
            onClick={() => player.seek(player.position + 15)}
          >
            <SkipForward size={18} />
          </button>
          <label className="preview-volume">
            <Volume2 size={17} />
            <input
              type="range"
              aria-label="Preview volume"
              min={0}
              max={1}
              step="0.01"
              value={player.level}
              onChange={(e) => player.volume(Number(e.target.value))}
            />
          </label>
        </>
      )}
      <button className="icon" aria-label="Close preview" onClick={player.stop}>
        <X size={18} />
      </button>
    </section>
  );
}
