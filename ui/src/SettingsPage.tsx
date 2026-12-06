import { ArrowLeft, Database, Image, Headphones, Download } from "lucide-react";
import type { Preferences, Report } from "./types";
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
          Import a database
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
