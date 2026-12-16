import { Artwork } from "./Artwork";
import { KeyBadge } from "./KeyBadge";
import type { KeyNotation } from "./keys";
import type { Entry, Track } from "./types";
import "./SetOutline.css";

type Props = {
  entries: Entry[];
  byId: Map<string, Track>;
  showArtwork: boolean;
  keyNotation: KeyNotation;
  onToggleKeyNotation: () => void;
  onInspect: (track: Track) => void;
};

export function SetOutline({
  entries,
  byId,
  showArtwork,
  keyNotation,
  onToggleKeyNotation,
  onInspect,
}: Props) {
  let act = 1;
  return (
    <section className="set-outline" aria-label="Set running order">
      <header className="set-outline-heading">
        <h3>Running order</h3>
        <span>{entries.length} songs</span>
      </header>
      {entries.length ? (
        <ol
          className="set-outline-list"
          tabIndex={0}
          aria-label="Ordered songs"
        >
          {entries.map((entry, index) => {
            const track = byId.get(entry.trackId);
            const title = track?.title || "Missing track";
            const breakLabel =
              entry.breakAfter && index < entries.length - 1
                ? `Act ${++act}`
                : "Act break";
            return (
              <li key={entry.trackId} data-track-id={entry.trackId}>
                <div
                  className={`set-outline-row ${showArtwork ? "with-artwork" : ""}`}
                >
                  <span className="set-outline-number">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  {showArtwork &&
                    (track ? (
                      <Artwork track={track} />
                    ) : (
                      <span className="set-outline-artwork-placeholder" />
                    ))}
                  <button
                    className="set-outline-title"
                    type="button"
                    disabled={!track}
                    aria-label={`Inspect ${title}`}
                    title={
                      track
                        ? `${track.title} · ${track.artist || "Unknown artist"}`
                        : entry.trackId
                    }
                    onClick={() => {
                      if (track) onInspect(track);
                    }}
                  >
                    <strong>{title}</strong>
                  </button>
                  <KeyBadge
                    value={entry.performanceKey || track?.key}
                    notation={keyNotation}
                    onToggle={onToggleKeyNotation}
                  />
                  <span
                    className="set-outline-bpm"
                    aria-label={track?.bpm ? `${track.bpm} BPM` : "Unknown BPM"}
                  >
                    {track?.bpm && Number.isFinite(track.bpm) && track.bpm > 0
                      ? Number(track.bpm.toFixed(1))
                      : "—"}
                  </span>
                </div>
                {entry.breakAfter && (
                  <div
                    className="set-outline-break"
                    role="separator"
                    aria-label={`Act break after ${title}`}
                  >
                    <span>{breakLabel}</span>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="set-outline-empty">
          Add songs to see your running order.
        </p>
      )}
    </section>
  );
}
