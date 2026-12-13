import {
  ArrowLeft,
  Database,
  Image,
  Headphones,
  Download,
  SlidersHorizontal,
  Clock3,
} from "lucide-react";
import type { Brief, Preferences, Report } from "./types";
import { SegmentedControl } from "./SegmentedControl";
export function SettingsPage({
  preferences,
  onChange,
  brief,
  onChangeBrief,
  onBack,
  report,
  onImport,
}: {
  preferences: Preferences;
  onChange: (p: Preferences) => void;
  brief: Brief;
  onChangeBrief: (brief: Brief) => void;
  onBack: () => void;
  report: Report | null;
  onImport: () => void;
}) {
  const weightSum =
    preferences.scoring.tempoWeight + preferences.scoring.keyWeight;
  const harmony =
    weightSum > 0
      ? Math.round((preferences.scoring.keyWeight / weightSum) * 100)
      : 50;
  return (
    <section className="settings-page">
      <button className="button" onClick={onBack}>
        <ArrowLeft size={17} />
        Back to set
      </button>
      <h1>Settings</h1>
      <div className="settings-section">
        <h2>
          <SlidersHorizontal size={20} /> Transition priorities
        </h2>
        <p>
          Favor smooth tempo changes, harmonic matches, or a balance of both.
        </p>
        <div className="mix-balance">
          <div>
            <span>Tempo</span>
            <output>
              {harmony === 50
                ? "Balanced"
                : harmony < 50
                  ? `${100 - harmony}% tempo`
                  : `${harmony}% harmony`}
            </output>
            <span>Harmony</span>
          </div>
          <input
            type="range"
            min="0"
            max="100"
            step="5"
            aria-label="Tempo versus harmony"
            aria-valuetext={`${100 - harmony}% tempo, ${harmony}% harmony`}
            value={harmony}
            onChange={(event) => {
              const t = Number(event.target.value) / 100;
              onChange({
                ...preferences,
                scoring: {
                  tempoWeight: Number((2 * (1 - t)).toFixed(2)),
                  keyWeight: Number((2 * t).toFixed(2)),
                },
              });
            }}
          />
        </div>
      </div>
      <div className="settings-section">
        <h2>
          <Clock3 size={20} /> Your mixing pace
        </h2>
        <p className="setting-label">Usually play each song</p>
        <SegmentedControl
          label="Usual song play length"
          value={String(preferences.playFraction)}
          options={[
            { value: "0.25", label: "Quick · 25%" },
            { value: "0.5", label: "50%" },
            { value: "0.75", label: "75%" },
            { value: "1", label: "Full song" },
          ]}
          onChange={(value) =>
            onChange({ ...preferences, playFraction: Number(value) })
          }
        />
        <p>
          Estimates and timed anchors use this share of each song. Actual timing
          depends on your cue points and transitions. Full song duration is
          shown separately.
        </p>
      </div>
      <div className="settings-section">
        <h2>
          <Image size={20} />
          Track cards
        </h2>
        <label className="settings-switch">
          <span>Show album covers</span>
          <input
            type="checkbox"
            checked={preferences.showArtwork}
            onChange={(e) =>
              onChange({ ...preferences, showArtwork: e.target.checked })
            }
          />
        </label>
        <p>Read embedded artwork from your audio files. No online lookup.</p>
      </div>
      <div className="settings-section">
        <h2>
          <Headphones size={20} />
          Previews
        </h2>
        <p className="setting-label">Start playback</p>
        <SegmentedControl
          label="Preview start"
          value={preferences.previewStart}
          options={[
            { value: "middle", label: "Middle of song" },
            { value: "beginning", label: "Beginning" },
          ]}
          onChange={(previewStart) =>
            onChange({ ...preferences, previewStart })
          }
        />
      </div>
      <div className="settings-section">
        <h2>
          <Download size={20} />
          Export
        </h2>
        <p className="setting-label">Default format</p>
        <SegmentedControl
          label="Default export format"
          value={preferences.defaultExport}
          options={[
            { value: "txt", label: "Text list" },
            { value: "m3u8", label: "M3U8" },
            { value: "vdjfolder", label: "VirtualDJ" },
            { value: "json", label: "Project" },
          ]}
          onChange={(defaultExport) =>
            onChange({ ...preferences, defaultExport })
          }
        />
      </div>
      <details className="settings-section advanced-planning">
        <summary>Advanced planning options</summary>
        <p>
          Optional rules for this set. Anchors and locked positions remain in
          the set builder.
        </p>
        <label>
          Artist spacing (minutes)
          <input
            aria-label="Artist spacing"
            type="number"
            min="0"
            max="1440"
            value={brief.artistSpacing}
            onChange={(event) =>
              onChangeBrief({
                ...brief,
                artistSpacing: Math.min(
                  1440,
                  Math.max(0, Number(event.target.value)),
                ),
              })
            }
          />
        </label>
        <div className="advanced-content">
          <p className="setting-label">Explicit content</p>
          <SegmentedControl
            label="Explicit content policy"
            value={brief.explicitPolicy}
            options={[
              { value: "Any / unknown allowed", label: "Any" },
              { value: "Clean + unknown", label: "Clean + unknown" },
              { value: "Clean only", label: "Clean only" },
            ]}
            onChange={(explicitPolicy) =>
              onChangeBrief({ ...brief, explicitPolicy })
            }
          />
        </div>
        <label className="settings-switch">
          <span>Assume controller key lock</span>
          <input
            type="checkbox"
            checked={brief.keyLock}
            onChange={(event) =>
              onChangeBrief({ ...brief, keyLock: event.target.checked })
            }
          />
        </label>
        <label className="settings-switch">
          <span>Allow half-step key shifts (±1 semitone)</span>
          <input
            type="checkbox"
            checked={brief.allowSemitoneShift}
            onChange={(event) =>
              onChangeBrief({
                ...brief,
                allowSemitoneShift: event.target.checked,
              })
            }
          />
        </label>
        <p>
          Key shifts are controller suggestions. Previews and playlist exports
          keep the original audio.
        </p>
      </details>
      <div className="settings-section">
        <h2>
          <Database size={20} />
          Library
        </h2>
        <p>
          {report
            ? `${report.tracks.toLocaleString()} tracks · ${report.lists} lists · ${report.source}`
            : "No library imported"}
        </p>
        <button className="button" onClick={onImport}>
          Import a library
        </button>
        {report?.notes.map((note, i) => (
          <p className="notice" key={i}>
            {note}
          </p>
        ))}
      </div>
    </section>
  );
}
