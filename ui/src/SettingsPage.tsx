import {
  ArrowLeft,
  Database,
  Image,
  Headphones,
  Download,
  SlidersHorizontal,
  Clock3,
} from "lucide-react";
import type { Preferences, Report } from "./types";
import { defaultScoring } from "./types";
export function SettingsPage({
  preferences,
  onChange,
  onBack,
  report,
  onImport,
}: {
  preferences: Preferences;
  onChange: (p: Preferences) => void;
  onBack: () => void;
  report: Report | null;
  onImport: () => void;
}) {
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
          Choose what makes a good transition for you. Zero ignores a cost;
          higher values give it more influence.
        </p>
        <div className="priority-presets" aria-label="Transition presets">
          {[
            { name: "Balanced", scoring: defaultScoring },
            {
              name: "Harmonic",
              scoring: { tempoWeight: 1, keyWeight: 3, genreWeight: 0.5 },
            },
            {
              name: "Tempo first",
              scoring: { tempoWeight: 3, keyWeight: 1, genreWeight: 0.5 },
            },
            {
              name: "Open format",
              scoring: { tempoWeight: 1, keyWeight: 0.5, genreWeight: 0 },
            },
          ].map(({ name, scoring }) => (
            <button
              className="button"
              key={name}
              onClick={() => onChange({ ...preferences, scoring })}
            >
              {name}
            </button>
          ))}
        </div>
        {(
          [
            ["tempoWeight", "Tempo continuity"],
            ["keyWeight", "Harmonic compatibility"],
            ["genreWeight", "Genre continuity"],
          ] as const
        ).map(([key, label]) => (
          <label className="priority-slider" key={key}>
            <span>{label}</span>
            <input
              type="range"
              min="0"
              max="3"
              step="0.25"
              aria-label={label}
              value={preferences.scoring[key]}
              onChange={(e) =>
                onChange({
                  ...preferences,
                  scoring: {
                    ...preferences.scoring,
                    [key]: Number(e.target.value),
                  },
                })
              }
            />
            <output>{preferences.scoring[key].toFixed(2)}×</output>
          </label>
        ))}
      </div>
      <div className="settings-section">
        <h2>
          <Clock3 size={20} /> Your mixing pace
        </h2>
        <label>
          Usually play each song
          <select
            aria-label="Usual song play length"
            value={preferences.playFraction}
            onChange={(e) =>
              onChange({ ...preferences, playFraction: Number(e.target.value) })
            }
          >
            <option value="0.25">Quick mixes · 25%</option>
            <option value="0.5">Half a song · 50%</option>
            <option value="0.75">Most of a song · 75%</option>
            <option value="1">Full songs · 100%</option>
          </select>
        </label>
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
        <label>
          Start playback
          <select
            value={preferences.previewStart}
            onChange={(e) =>
              onChange({
                ...preferences,
                previewStart: e.target.value as Preferences["previewStart"],
              })
            }
          >
            <option value="middle">Middle of the song</option>
            <option value="beginning">Beginning of the song</option>
          </select>
        </label>
      </div>
      <div className="settings-section">
        <h2>
          <Download size={20} />
          Export
        </h2>
        <label>
          Default format
          <select
            value={preferences.defaultExport}
            onChange={(e) =>
              onChange({
                ...preferences,
                defaultExport: e.target.value as Preferences["defaultExport"],
              })
            }
          >
            <option value="txt">Numbered text list (.txt)</option>
            <option value="m3u8">M3U8 playlist</option>
            <option value="vdjfolder">VirtualDJ list</option>
            <option value="json">Crate Relay project</option>
          </select>
        </label>
      </div>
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
