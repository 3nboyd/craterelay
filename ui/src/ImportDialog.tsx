import { useState } from "react";
import { Database, FolderOpen, ArrowRight, Upload } from "lucide-react";
import { Modal } from "./Modal";
import type { Library } from "./types";
export function ImportDialog({
  onClose,
  onImported,
  hasLibrary,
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
  async function scan() {
    try {
      const folder = await window.crate?.selectLibraryFolder();
      if (!folder) return;
      const found = await window.crate!.discoverLibraries(folder);
      setCandidates(found);
      if (!found.length)
        setError(
          "No supported databases found in that folder. You can still choose an XML or CSV export.",
        );
      else {
        setError("");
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
      title="Bring your library."
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <div className="modal-body">
        <p className="muted">
          Choose a database file or scan a USB/library folder. Everything stays
          local; the source is only read.
        </p>
        <button
          className="button full"
          onClick={scan}
          disabled={busy || !window.crate}
        >
          <FolderOpen size={16} />
          Find databases on a USB or folder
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
          className="file-drop"
          onClick={() => pick("file")}
          disabled={busy || !window.crate}
        >
          <Database size={30} />
          <strong>
            {file ? file.split(/[\\/]/).pop() : "Choose library export"}
          </strong>
          <span>
            VirtualDJ · Serato database V2 · Engine DJ m.db · Rekordbox XML /
            export.pdb
          </span>
        </button>
        {file && <p className="filepath">{file}</p>}
        {/\.xml$/i.test(file) ? (
          <>
            <div className="section-label">
              VIRTUALDJ LISTS <span>OPTIONAL</span>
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
            <p className="hint">
              For VirtualDJ XML, optionally include the MyLists folder beside
              the database. Rekordbox playlists are already included in its XML
              export.
            </p>
          </>
        ) : (
          <p className="hint">
            For a simple VirtualDJ import, show Length, BPM, Key and File Path
            columns, then use Browser Options → Export browser view → CSV. One
            populated CSV is enough.
          </p>
        )}
        <details>
          <summary>Map a moved drive or Windows path</summary>
          <p className="hint">
            Apply an explicit root mapping to database and list paths. Original
            values are preserved.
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
        {hasLibrary && (
          <p className="notice">
            Your current database and set stay saved so you can switch back.
            Save a project copy first if you want to keep the current set.
          </p>
        )}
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
        <span className="hint">
          Source databases and audio tags are read-only.
        </span>
        <button
          className="button primary"
          disabled={!file || busy || Boolean(from) !== Boolean(to)}
          onClick={run}
        >
          {busy ? "Reading library…" : "Import library"}
          {busy ? <Upload size={15} /> : <ArrowRight size={15} />}
        </button>
      </footer>
    </Modal>
  );
}
