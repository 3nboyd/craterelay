import { useState } from "react";
import { Database, FolderOpen, ArrowRight, Upload } from "lucide-react";
import { Modal } from "./Modal";
import type { Library } from "./types";
export function ImportDialog({
  onClose,
  onImported,
  hasLibrary,
}: {
  onClose: () => void;
  onImported: (v: Library) => void;
  hasLibrary: boolean;
}) {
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
      if (v) (kind === "file" ? setFile : setLists)(v);
    } catch (e) {
      setError(String(e));
    }
  }
  async function run() {
    if (!window.crate) return;
    setBusy(true);
    setError("");
    try {
      const result = await window.crate.importLibrary({
        filePath: file,
        listsPath: lists || undefined,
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
          Choose a database from your computer. Everything stays local; the
          source is only read.
        </p>
        <button
          className="file-drop"
          onClick={() => pick("file")}
          disabled={busy || !window.crate}
        >
          <Database size={30} />
          <strong>
            {file ? file.split(/[\\/]/).pop() : "Choose database file"}
          </strong>
          <span>VirtualDJ database.xml · Rekordbox XML</span>
        </button>
        {file && <p className="filepath">{file}</p>}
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
          Lists live beside the database, in MyLists. Without them you can still
          browse by music folder.
        </p>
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
            Import replaces this app’s active library and set. Save a project
            copy first if you want to keep the current set.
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
          Serato / Engine binary readers are planned.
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
