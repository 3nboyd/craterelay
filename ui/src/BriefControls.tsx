import type { Brief } from "./types";
export function BriefControls({
  brief,
  onChange,
}: {
  brief: Brief;
  onChange: (v: Brief) => void;
}) {
  const set = <K extends keyof Brief>(key: K, value: Brief[K]) =>
    onChange({ ...brief, [key]: value });
  return (
    <section className="inline-brief" aria-label="Set brief">
      <label className="brief-target">
        <span>Arrange</span>
        <div>
          <select
            aria-label="Plan by"
            value={brief.mode}
            onChange={(e) => set("mode", e.target.value as Brief["mode"])}
          >
            <option value="all">All selected tracks</option>
            <option value="tracks">Track count</option>
            <option value="minutes">Estimated minutes</option>
          </select>
          {brief.mode !== "all" && (
            <input
              aria-label="Target"
              type="number"
              min="1"
              max="20000"
              value={brief.target}
              onChange={(e) =>
                set(
                  "target",
                  Math.min(20000, Math.max(1, Number(e.target.value))),
                )
              }
            />
          )}
        </div>
      </label>
      <label>
        <span>Starts at</span>
        <input
          aria-label="Start time"
          type="time"
          value={brief.startTime}
          onChange={(e) => {
            if (e.target.value) set("startTime", e.target.value);
          }}
        />
      </label>
      <label>
        <span>Transitions</span>
        <select
          aria-label="Transition style"
          value={brief.transition}
          onChange={(e) => set("transition", e.target.value)}
        >
          {["Blend", "Short blend", "Cut", "Echo out", "Unconstrained"].map(
            (v) => (
              <option key={v}>{v}</option>
            ),
          )}
        </select>
      </label>
      <label
        className="semitone-control"
        title="Permit transposing a track by one semitone up or down on your controller. This does not mean half-time BPM."
      >
        <input
          type="checkbox"
          checked={brief.allowSemitoneShift}
          onChange={(e) => set("allowSemitoneShift", e.target.checked)}
        />
        <span>
          Allow half-step key shifts<small>±1 semitone</small>
        </span>
      </label>
      <details className="extra-rules">
        <summary>More rules</summary>
        <div>
          <label>
            Artist spacing (minutes)
            <input
              aria-label="Artist spacing"
              type="number"
              min="0"
              max="1440"
              value={brief.artistSpacing}
              onChange={(e) =>
                set(
                  "artistSpacing",
                  Math.min(1440, Math.max(0, Number(e.target.value))),
                )
              }
            />
          </label>
          <label>
            Explicit content
            <select
              value={brief.explicitPolicy}
              onChange={(e) => set("explicitPolicy", e.target.value)}
            >
              {["Any / unknown allowed", "Clean only", "Clean + unknown"].map(
                (v) => (
                  <option key={v}>{v}</option>
                ),
              )}
            </select>
          </label>
          <label className="check-label">
            <input
              type="checkbox"
              checked={brief.keyLock}
              onChange={(e) => set("keyLock", e.target.checked)}
            />
            Assume controller key lock
          </label>
        </div>
      </details>
    </section>
  );
}
