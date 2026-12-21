import { useState } from "react";
import { Files, HardDrive, FolderOpen, ArrowRight, Upload } from "lucide-react";
import { Modal } from "./Modal";
import { HelpTip } from "./HelpTip";
import "./ImportDialog.css";
import type { Library } from "./types";
export function ImportDialog({
  onClose,
  onImported,
  beforeImport,
}: {
  onClose: () => void;
  onImported: (v: Library) => void;
  hasLibrary: boolean;
  beforeImport?: () => Promise<void>;
}) {
  const [candidates, setCandidates] = useState<
    { name: string; path: string; format: string }[]
  >([]);
  const [sourceLabel, setSourceLabel] = useState("");
  const [suggestedName, setSuggestedName] = useState("");
  async function scan() {
    try {
      const folder = await window.crate?.selectLibraryFolder();
      if (!folder) return;
      const found = await window.crate!.discoverLibraries(folder);
      setCandidates(found);
      if (!found.length) {
        setFile("");
        setLists("");
        setSuggestedName("");
        setError(
          "No supported databases found in that folder. You can still choose an XML or CSV export.",
        );
      } else {
        setError("");
        setSuggestedName(folder.split(/[\\/]/).filter(Boolean).at(-1) || "");
        setFile(found[0].path);
        setLists("");
      }
    } catch (error) {
      setError(String(error));
    }
  }
  const [file, setFile] = useState(""),
    [lists, setLists] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function pick(kind: "file" | "lists") {
    try {
      const v =
        kind === "file"
          ? await window.crate?.selectDatabase()
          : await window.crate?.selectLists();
      if (v) {
        if (kind === "file") {
          setFile(v);
          setLists("");
          setSuggestedName("");
          setCandidates([]);
        } else setLists(v);
      }
    } catch (e) {
      setError(String(e));
    }
  }
  async function run() {
    if (!window.crate) return;
    setBusy(true);
    setError("");
    try {
      await beforeImport?.();
      const result = await window.crate.importLibrary({
        filePath: file,
        sourceLabel: sourceLabel.trim() || suggestedName || undefined,
        listsPath: /\.xml$/i.test(file) ? lists || undefined : undefined,
        pathMappings: from && to ? [{ from, to }] : [],
      });
      onImported(result);
      onClose();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title="Database import"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <div className="modal-body">
        <div className="import-heading">
          <span>Choose a file or find a database on a drive.</span>
          <HelpTip label="Supported database formats">
            VirtualDJ XML or CSV, Serato location.sqlite or database V2, Engine
            DJ m.db, and Rekordbox XML or USB export.pdb. Crate Relay keeps a
            local copy of the database and supported lists. Audio stays at its
            original paths.
          </HelpTip>
        </div>
        <button
          className="button full"
          onClick={scan}
          disabled={busy || !window.crate}
        >
          <HardDrive size={16} />
          Find on drive or folder
        </button>
        {candidates.length > 0 && (
          <div
            className="database-candidates"
            role="group"
            aria-label="Databases found"
          >
            {candidates.map((candidate) => (
              <button
                key={candidate.path}
                className={`button ${file === candidate.path ? "primary" : ""}`}
                aria-pressed={file === candidate.path}
                disabled={busy}
                onClick={() => {
                  setFile(candidate.path);
                  setLists("");
                }}
              >
                {candidate.name}
              </button>
            ))}
          </div>
        )}
        <button
          className="database-file-picker"
          onClick={() => pick("file")}
          disabled={busy || !window.crate}
        >
          <Files size={22} />
          <span>
            {file ? file.split(/[\\/]/).pop() : "Choose database file"}
          </span>
          <FolderOpen size={17} />
        </button>
        {file && (
          <>
            <p className="filepath">{file}</p>
            <label>
              Library name
              <input
                maxLength={100}
                value={sourceLabel}
                placeholder={suggestedName || file.split(/[\\/]/).pop()}
                onChange={(e) => setSourceLabel(e.target.value)}
                disabled={busy}
              />
            </label>
          </>
        )}
        {/\.xml$/i.test(file) ? (
          <>
            <div className="import-heading">
              <span>Additional lists</span>
              <HelpTip label="Additional XML playlists">
                Crate Relay finds VirtualDJ MyLists next to database.xml. Choose
                a folder here if the lists are stored elsewhere.
              </HelpTip>
            </div>
            <button
              className="button full"
              disabled={busy || !window.crate}
              onClick={() => pick("lists")}
            >
              <FolderOpen size={16} />
              {lists ? "Change MyLists folder" : "Choose MyLists folder"}
            </button>
            {lists && <p className="filepath">{lists}</p>}
          </>
        ) : null}
        <details>
          <summary>Map a moved drive or Windows path</summary>
          <p className="hint">
            Use this if your music has moved to another drive.
          </p>
          <label>
            Original root
            <input
              placeholder="D:"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label>
            Current root
            <input
              placeholder="/Volumes/SANDISK"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
        </details>
        {!window.crate && (
          <p className="notice">File import is available in the desktop app.</p>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
      <footer>
        <HelpTip label="CSV import help">
          Include song title, artist, BPM, key, duration, and file path columns.
          In VirtualDJ, use Browser Options → Export browser view → CSV.
        </HelpTip>
        <button
          className="button primary"
          disabled={!file || busy || Boolean(from) !== Boolean(to)}
          onClick={run}
        >
          {busy ? "Copying and importing…" : "Import database"}
          {busy ? <Upload size={15} /> : <ArrowRight size={15} />}
        </button>
      </footer>
    </Modal>
  );
}
