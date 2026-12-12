import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Flag,
  Link2,
  LockKeyhole,
  Unlock,
  Pause,
  Pin,
  Play,
  X,
} from "lucide-react";
import type { Anchor, Entry, Track } from "./types";
import { duration } from "./types";
import { Artwork } from "./Artwork";
import { SegmentedControl } from "./SegmentedControl";
type Props = {
  entries: Entry[];
  byId: Map<string, Track>;
  elapsed: number[];
  showArtwork: boolean;
  playingId: string | null;
  onPreview: (t: Track) => void;
  onInspect: (t: Track) => void;
  onChangeEntry: (id: string, value: Partial<Entry>) => void;
  onMove: (from: number, to: number) => void;
  onRemove: (id: string) => void;
  onDrop: (event: React.DragEvent, index?: number) => void;
  must: Set<string>;
  onMust: (id: string) => void;
  notify: (message: string) => void;
};
export function SetGraph({
  entries,
  byId,
  elapsed,
  showArtwork,
  playingId,
  onPreview,
  onInspect,
  onChangeEntry,
  onMove,
  onRemove,
  onDrop,
  must,
  onMust,
  notify,
}: Props) {
  const [editor, setEditor] = useState<{
    id: string;
    kind: Anchor["kind"];
    value: string;
  } | null>(null);
  const bpms = entries
    .map((e) => byId.get(e.trackId)?.bpm)
    .filter((b): b is number => typeof b === "number" && Number.isFinite(b));
  const low = bpms.length ? Math.floor((Math.min(...bpms) - 5) / 10) * 10 : 100;
  const high = bpms.length
    ? Math.max(low + 20, Math.ceil((Math.max(...bpms) + 5) / 10) * 10)
    : 140;
  const cardWidth = 238,
    step = 280,
    width = Math.max(780, 90 + Math.max(entries.length, 3) * step);
  const axisY = (bpm: number) => 100 + ((high - bpm) / (high - low)) * 200;
  const nodes = entries.map((e, i) => ({
    entry: e,
    track: byId.get(e.trackId),
    x: 70 + i * step,
    y: byId.get(e.trackId)?.bpm ? axisY(byId.get(e.trackId)!.bpm!) - 65 : 350,
  }));
  function openEditor(e: Entry, index: number) {
    setEditor({
      id: e.trackId,
      kind: e.anchor?.kind || "position",
      value: e.anchor?.value || String(index + 1),
    });
  }
  function pin(e: Entry, index: number) {
    if (e.anchor) {
      onChangeEntry(e.trackId, { anchor: undefined });
      if (editor?.id === e.trackId) setEditor(null);
    } else {
      onChangeEntry(e.trackId, {
        anchor: { kind: "position", value: String(index + 1) },
      });
      setEditor({ id: e.trackId, kind: "position", value: String(index + 1) });
    }
  }
  function apply() {
    if (!editor) return;
    const index = entries.findIndex((e) => e.trackId === editor.id);
    const v = editor.value.trim();
    const kind = editor.kind;
    const valid =
      kind === "position"
        ? Number(v) === index + 1
        : kind === "progress"
          ? v !== "" && Number(v) >= 0 && Number(v) <= 100
          : kind === "clock"
            ? /^([01]\d|2[0-3]):[0-5]\d$/.test(v)
            : /^\d+:[0-5]\d$/.test(v);
    if (!valid) {
      notify("Enter a valid time, percentage, or current slot.");
      return;
    }
    onChangeEntry(editor.id, { anchor: { kind, value: v } });
    setEditor(null);
  }
  return (
    <div className="graph-workspace">
      <div className="graph-guide">
        <span title="Section choices aim at the first, middle or final third. Pins and locks take priority.">
          Sections are flexible
        </span>
        <span>
          <Pin size={12} /> Pin a moment
        </span>
        <span>
          <Link2 size={12} /> Keep a pair
        </span>
        <span>Drag to reorder · Alt + ← / →</span>
      </div>
      <div
        className="graph-scroll"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.stopPropagation();
          onDrop(e);
        }}
      >
        <div className="set-graph" style={{ width }}>
          <svg
            className="graph-lines"
            width={width}
            height="470"
            aria-label="Track BPM by running order"
          >
            {[0, 1, 2, 3, 4].map((i) => {
              const bpm = high - ((high - low) * i) / 4;
              const y = axisY(bpm);
              return (
                <g key={i}>
                  <line
                    x1="55"
                    x2={width - 20}
                    y1={y}
                    y2={y}
                    stroke="#30383c"
                    strokeDasharray="3 7"
                  />
                  <text x="16" y={y + 4} fill="#91a0a8" fontSize="12">
                    {Math.round(bpm)}
                  </text>
                </g>
              );
            })}
            <text x="16" y="53" fill="#9eabb2" fontSize="11">
              BPM
            </text>
            {nodes.slice(0, -1).map((node, i) => {
              const next = nodes[i + 1];
              const y1 = node.y + 65,
                y2 = next.y + 65;
              return (
                <path
                  key={node.entry.trackId}
                  d={`M ${node.x + cardWidth} ${y1} C ${node.x + cardWidth + 24} ${y1}, ${next.x - 24} ${y2}, ${next.x} ${y2}`}
                  fill="none"
                  stroke={node.entry.transitionLocked ? "#caf574" : "#5c7162"}
                  strokeWidth={node.entry.transitionLocked ? 3 : 2}
                />
              );
            })}
          </svg>
          {!entries.length && (
            <div className="empty-graph">
              <h3>Drop tracks onto the graph</h3>
              <p>Use the pin beside any track to add an anchor.</p>
              <div>
                {["Opener", "Next track", "Closer"].map((name, i) => (
                  <div key={name} className="empty-graph-slot">
                    <span>0{i + 1}</span>
                    <Pin size={20} />
                    <strong>{name}</strong>
                  </div>
                ))}
              </div>
            </div>
          )}
          {nodes.map(({ entry: e, track: t, x, y }, index) =>
            !t ? null : (
              <article
                className={`graph-card ${e.anchor ? "anchored" : ""}`}
                key={e.trackId}
                data-section={e.section}
                style={{ left: x, top: y, width: cardWidth }}
                draggable={!e.locked && e.anchor?.kind !== "position"}
                onDragStart={(event) => {
                  event.stopPropagation();
                  event.dataTransfer.setData(
                    "application/x-crate-track",
                    e.trackId,
                  );
                }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.stopPropagation();
                  onDrop(event, index);
                }}
                tabIndex={0}
                aria-label={`Set position ${index + 1}: ${t.title}`}
                onKeyDown={(event) => {
                  if (
                    event.altKey &&
                    ["ArrowLeft", "ArrowRight"].includes(event.key)
                  ) {
                    event.preventDefault();
                    onMove(index, index + (event.key === "ArrowLeft" ? -1 : 1));
                  }
                }}
              >
                <div className="graph-card-top">
                  <span className="graph-slot">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span
                    className="graph-time"
                    title="Estimated start at your usual mixing pace"
                  >
                    ≈ {duration(elapsed[index])}
                  </span>
                  <button
                    className={`icon ${e.locked ? "enabled" : ""}`}
                    title={
                      e.locked
                        ? "Unlock position"
                        : "Lock this position during generation"
                    }
                    aria-pressed={e.locked}
                    aria-label={`${e.locked ? "Unlock" : "Lock"} position ${index + 1}`}
                    onClick={() =>
                      onChangeEntry(e.trackId, { locked: !e.locked })
                    }
                  >
                    {e.locked ? (
                      <LockKeyhole size={14} />
                    ) : (
                      <Unlock size={14} />
                    )}
                  </button>
                  <button
                    className="icon"
                    aria-label={`Remove ${t.title} from set`}
                    onClick={() => onRemove(e.trackId)}
                  >
                    <X size={14} />
                  </button>
                </div>
                <div className="graph-song">
                  {showArtwork && <Artwork track={t} />}
                  <button className="graph-name" onClick={() => onInspect(t)}>
                    <strong>{t.title}</strong>
                    <span>{t.artist || "Unknown artist"}</span>
                  </button>
                </div>
                <div className="graph-metadata">
                  <strong>
                    {t.bpm ? Number(t.bpm.toFixed(1)) : "—"}
                    <small>BPM</small>
                  </strong>
                  <span
                    className="graph-key"
                    title={
                      e.semitones
                        ? `Original: ${t.key}. Shift ${e.semitones > 0 ? "+" : ""}${e.semitones} semitone on your controller.`
                        : t.key
                    }
                  >
                    {e.semitones ? e.performanceKey : t.key || "Unknown key"}
                  </span>
                  {Boolean(e.semitones) && (
                    <span className="key-shift">
                      {e.semitones! > 0 ? "+" : ""}
                      {e.semitones} st
                    </span>
                  )}
                  <button
                    className="track-play"
                    aria-label={`Preview set track ${t.title}`}
                    onClick={() => onPreview(t)}
                  >
                    {playingId === t.id ? (
                      <Pause size={15} fill="currentColor" />
                    ) : (
                      <Play size={15} fill="currentColor" />
                    )}
                  </button>
                </div>
                <div className="graph-actions">
                  <button
                    className={`pin-track ${e.anchor ? "enabled" : ""}`}
                    aria-label={`${e.anchor ? "Unpin" : "Pin"} ${t.title}`}
                    aria-pressed={Boolean(e.anchor)}
                    onClick={() => pin(e, index)}
                  >
                    <Pin size={14} />
                    {e.anchor ? "Pinned" : "Pin here"}
                  </button>
                  <button
                    className={must.has(t.id) ? "icon enabled" : "icon"}
                    aria-label={`Toggle must-play ${t.title}`}
                    title="Must play"
                    onClick={() => onMust(t.id)}
                  >
                    <Flag size={13} />
                  </button>
                  <button
                    className="icon"
                    aria-label={`Move ${t.title} left`}
                    disabled={index === 0}
                    onClick={() => onMove(index, index - 1)}
                  >
                    <ArrowLeft size={14} />
                  </button>
                  <button
                    className="icon"
                    aria-label={`Move ${t.title} right`}
                    disabled={index === entries.length - 1}
                    onClick={() => onMove(index, index + 1)}
                  >
                    <ArrowRight size={14} />
                  </button>
                </div>
                <SegmentedControl
                  compact
                  label={`Section for ${t.title}`}
                  value={e.section || ""}
                  options={[
                    { value: "start", label: "Start" },
                    { value: "middle", label: "Middle" },
                    { value: "end", label: "End" },
                    {
                      value: "clear",
                      label: "Clear",
                      title: "Clear section preference",
                    },
                  ]}
                  onChange={(section) =>
                    onChangeEntry(e.trackId, {
                      section:
                        section === "start" ||
                        section === "middle" ||
                        section === "end"
                          ? section
                          : undefined,
                    })
                  }
                />
                {e.anchor && (
                  <button
                    className="graph-anchor-label"
                    aria-label={`Edit anchor for ${t.title}`}
                    onClick={() => openEditor(e, index)}
                  >
                    <Pin size={12} />
                    {e.anchor.kind === "position"
                      ? `Slot ${e.anchor.value}`
                      : e.anchor.kind === "elapsed"
                        ? `${e.anchor.value} into set`
                        : e.anchor.kind === "clock"
                          ? e.anchor.value
                          : `${e.anchor.value}%`}
                  </button>
                )}
                {index < entries.length - 1 && (
                  <button
                    className={`graph-pair ${e.transitionLocked ? "enabled" : ""}`}
                    aria-label={`${e.transitionLocked ? "Unlock" : "Lock"} pair after ${t.title}`}
                    aria-pressed={e.transitionLocked}
                    title={
                      e.transitionLocked
                        ? "Unlock this pair"
                        : "Keep these two tracks together"
                    }
                    onClick={() =>
                      onChangeEntry(e.trackId, {
                        transitionLocked: !e.transitionLocked,
                      })
                    }
                  >
                    <Link2 size={13} />
                    {e.transitionLocked ? "Pair locked" : "Lock pair"}
                  </button>
                )}
              </article>
            ),
          )}
          {bpms.length < entries.length && (
            <div className="unknown-bpm-label">Unknown BPM</div>
          )}
        </div>
      </div>
      {editor && entries.some((e) => e.trackId === editor.id) && (
        <form
          className="inline-anchor"
          onSubmit={(e) => {
            e.preventDefault();
            apply();
          }}
        >
          <div>
            <Pin size={17} />
            <strong>{byId.get(editor.id)?.title}</strong>
          </div>
          <label>
            Anchor at
            <select
              aria-label="Anchor type"
              value={editor.kind}
              onChange={(event) => {
                const kind = event.target.value as Anchor["kind"];
                const index = entries.findIndex((e) => e.trackId === editor.id);
                setEditor({
                  ...editor,
                  kind,
                  value:
                    kind === "position"
                      ? String(index + 1)
                      : kind === "elapsed"
                        ? duration(elapsed[index])
                        : kind === "clock"
                          ? "21:00"
                          : "50",
                });
              }}
            >
              <option value="position">This slot</option>
              <option value="elapsed">Elapsed time</option>
              <option value="clock">Clock time</option>
              <option value="progress">Set progress (%)</option>
            </select>
          </label>
          <label>
            {editor.kind === "position"
              ? "Slot"
              : editor.kind === "progress"
                ? "Percent"
                : "Time"}
            <input
              aria-label="Anchor value"
              value={editor.value}
              readOnly={editor.kind === "position"}
              onChange={(e) => setEditor({ ...editor, value: e.target.value })}
              placeholder={editor.kind === "clock" ? "22:30" : "30:00"}
            />
          </label>
          <button className="button primary" type="submit">
            <Check size={15} />
            Apply
          </button>
          <button
            className="icon"
            type="button"
            aria-label="Close anchor editor"
            onClick={() => setEditor(null)}
          >
            <X size={17} />
          </button>
        </form>
      )}
    </div>
  );
}
