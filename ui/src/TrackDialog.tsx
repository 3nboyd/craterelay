import type { Track } from "./types";
import { duration } from "./types";
import { Modal } from "./Modal";
import { Disc3, Flag, Ban, Play, Pause } from "lucide-react";
export function TrackDialog({
  track,
  playing,
  onPreview,
  onClose,
  onAdd,
  must,
  banned,
  onMust,
  onBan,
}: {
  track: Track;
  playing: boolean;
  onPreview: () => void;
  onClose: () => void;
  onAdd: () => void;
  must: boolean;
  banned: boolean;
  onMust: () => void;
  onBan: () => void;
}) {
  const cues = track.cues.filter((c) => c.type === "cue" || c.type === "loop");
  const seconds = track.duration || 1;
  return (
    <Modal title="Track details" onClose={onClose}>
      <div className="modal-body">
        <div className="track-hero">
          <div className="album large">
            <Disc3 size={40} />
          </div>
          <div>
            <h2>{track.title}</h2>
            <p>{track.artist || "Unknown artist"}</p>
            <span className="tag">{track.source}</span>
          </div>
        </div>
        <div className="detail-stats">
          <div>
            <span>BPM</span>
            <strong>{track.bpm?.toFixed(1) || "—"}</strong>
          </div>
          <div>
            <span>KEY</span>
            <strong>{track.key || "—"}</strong>
          </div>
          <div>
            <span>LENGTH</span>
            <strong>{duration(track.duration)}</strong>
          </div>
        </div>
        <div className="track-rules">
          <button onClick={onPreview}>
            {playing ? <Pause size={17} /> : <Play size={17} />}{" "}
            {playing ? "Pause" : "Preview from middle"}
          </button>
          <button onClick={onMust} className={must ? "enabled" : ""}>
            <Flag size={13} />
            {must ? "Must play" : "Mark must-play"}
          </button>
          <button onClick={onBan} className={banned ? "enabled" : ""}>
            <Ban size={13} />
            {banned ? "Excluded" : "Exclude from planning"}
          </button>
        </div>
        <div className="section-label">
          CUES & LOOPS <span>{cues.length}</span>
        </div>
        <div className="cue-strip">
          {cues
            .filter((c) => c.position !== null)
            .map((c, i) => (
              <span
                key={i}
                style={{
                  left: `${Math.min(98, Math.max(0, (c.position! / seconds) * 100))}%`,
                }}
                title={`${c.name || c.type} · ${duration(c.position)}`}
              >
                <Flag size={12} />
              </span>
            ))}
        </div>
        <p className="hint">Saved cue positions.</p>
        <div className="cue-list">
          {cues.map((c, i) => (
            <div key={i}>
              <span className="tag">{c.number || i + 1}</span>
              <span>
                {c.name ||
                  `${c.type === "loop" ? "Loop" : "Cue"} ${c.number || i + 1}`}
              </span>
              <code>{duration(c.position)}</code>
            </div>
          ))}
          {!cues.length && (
            <p className="muted">No saved cue or loop records.</p>
          )}
        </div>
        <details>
          <summary>Source & provenance</summary>
          <p className="hint">Current path</p>
          <p className="filepath">{track.path}</p>
          <p className="hint">Original path</p>
          <p className="filepath">{track.originalPath}</p>
          <p className="hint">Explicitness is unknown.</p>
          <pre>{JSON.stringify(track.raw, null, 2)}</pre>
        </details>
      </div>
      <footer>
        <span className="hint">{track.genre || "No genre tag"}</span>
        <button className="button primary" onClick={onAdd}>
          Add to set
        </button>
      </footer>
    </Modal>
  );
}
