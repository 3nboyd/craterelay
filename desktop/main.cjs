const {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  Menu,
  protocol,
  nativeTheme,
  nativeImage,
  shell,
} = require("electron");
const { spawn } = require("node:child_process");
const { createInterface } = require("node:readline");
const fs = require("node:fs/promises");
const path = require("node:path");
let window,
  core,
  nextId = 0;
const pending = new Map(),
  chosenFiles = new Set(),
  chosenFolders = new Set();
const { audioResponse, resolveMedia } = require("./audio.cjs");
const { randomUUID } = require("node:crypto");
const mediaTokens = new Map();
const artworkCache = new Map();
const { ProjectFiles, filename: projectFilename } = require("./projects.cjs");
let projectFiles;
let closePrompt = false;
let closingApproved = false;
let closeAttempt;
let closeSave;
const writtenFiles = new Set();
protocol.registerSchemesAsPrivileged([
  {
    scheme: "crate-audio",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
    },
  },
]);
const root = path.join(__dirname, "..");
app.setName("Crate Relay");
if (process.env.CRATE_USER_DATA)
  app.setPath("userData", path.resolve(process.env.CRATE_USER_DATA));
else app.setPath("userData", path.join(app.getPath("appData"), "Crate Relay"));
function request(method, args = {}) {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error("Python service timed out."));
    }, 120000);
    pending.set(id, { resolve, reject, timer });
    core.stdin.write(JSON.stringify({ id, method, args }) + "\n", (error) => {
      if (error) {
        clearTimeout(timer);
        pending.delete(id);
        reject(error);
      }
    });
  });
}
function startCore() {
  const executable = app.isPackaged
    ? path.join(
        process.resourcesPath,
        "python",
        "crate-relay-core",
        process.platform === "win32"
          ? "crate-relay-core.exe"
          : "crate-relay-core",
      )
    : process.env.CRATE_PYTHON ||
      path.join(
        root,
        ".venv",
        process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
      );
  const args = app.isPackaged ? [] : [path.join(root, "backend/service.py")];
  args.push(path.join(app.getPath("userData"), "catalog.sqlite"));
  core = spawn(executable, args, {
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });
  const fail = (message) => {
    for (const p of pending.values()) {
      clearTimeout(p.timer);
      p.reject(new Error(message));
    }
    pending.clear();
  };
  core.on("error", (error) =>
    fail(`Python core could not start: ${error.message}`),
  );
  core.on("exit", () => fail("Python core stopped. Restart the app."));
  core.stderr.on("data", (bytes) => console.error("[core]", bytes.toString()));
  createInterface({ input: core.stdout }).on("line", (line) => {
    try {
      const reply = JSON.parse(line),
        p = pending.get(reply.id);
      if (!p) return;
      clearTimeout(p.timer);
      pending.delete(reply.id);
      if (reply.error) p.reject(new Error(reply.error.message));
      else p.resolve(reply.result);
    } catch (error) {
      console.error("Invalid core response", error.message);
    }
  });
}
function handle(channel, fn) {
  ipcMain.handle(`crate:${channel}`, (event, ...args) => {
    if (
      !window ||
      event.sender !== window.webContents ||
      event.senderFrame !== window.webContents.mainFrame
    )
      throw new Error("Untrusted sender.");
    return fn(...args);
  });
}
async function writeNew(filePath, content, encoding, protectedRoots) {
  const directory = await fs.realpath(path.dirname(filePath));
  const destinationDevice = (await fs.stat(directory)).dev;
  for (const root of protectedRoots) {
    const source = await fs.stat(root).catch((error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (!source) continue;
    const realRoot = await fs.realpath(root);
    const isMountedSource =
      realRoot !== path.parse(realRoot).root &&
      source.dev !== (await fs.stat(path.dirname(root))).dev;
    const relative = path.relative(realRoot, directory);
    if (
      (isMountedSource && source.dev === destinationDevice) ||
      !relative ||
      (!relative.startsWith(".." + path.sep) &&
        relative !== ".." &&
        !path.isAbsolute(relative))
    ) {
      throw new Error(
        "Choose an export location outside the imported source drive.",
      );
    }
  }
  await fs.writeFile(path.join(directory, path.basename(filePath)), content, {
    encoding,
    flag: "wx",
  });
  return { saved: true, path: filePath };
}
async function preparePreview(trackId) {
  const media = await request("media", { trackId });
  media.path = await resolveMedia(media);
  try {
    const stat = await fs.stat(media.path);
    if (!stat.isFile()) throw new Error("Not a file");
    if (!/\.(mp3|flac|m4a|wav|aiff?|aac|ogg|opus|mp4)$/i.test(media.path))
      throw new Error("Unsupported audio format");
  } catch {
    return {
      available: false,
      path: media.path,
      message: "Audio file unavailable. Connect its drive or locate the file.",
    };
  }
  mediaTokens.clear();
  const token = randomUUID();
  mediaTokens.set(token, media.path);
  return {
    available: true,
    url: `crate-audio://local/${token}`,
    path: media.path,
  };
}
function register() {
  protocol.handle("crate-audio", async (req) => {
    const parsed = new URL(req.url);
    const file =
      parsed.hostname === "local" && mediaTokens.get(parsed.pathname.slice(1));
    if (!file) return new Response("Not found", { status: 404 });
    return audioResponse(req, file);
  });
  handle("preview", (trackId) => preparePreview(trackId));
  handle("locateAudio", async (trackId) => {
    await request("media", { trackId });
    const result = await dialog.showOpenDialog(window, {
      title: "Locate audio file",
      properties: ["openFile"],
      filters: [
        {
          name: "Audio",
          extensions: [
            "mp3",
            "flac",
            "m4a",
            "wav",
            "aif",
            "aiff",
            "aac",
            "ogg",
            "opus",
            "mp4",
          ],
        },
      ],
    });
    if (result.canceled) return null;
    await request("locate", { trackId, filePath: result.filePaths[0] });
    return preparePreview(trackId);
  });
  handle("load", () => request("load"));
  handle("preferences", (preferences) =>
    request("preferences", { preferences }),
  );
  handle("artwork", async (trackId) => {
    const media = await request("media", { trackId });
    media.path = await resolveMedia(media);
    if (artworkCache.has(media.path)) return artworkCache.get(media.path);
    const raw = await request("artwork", { filePath: media.path });
    let result = null;
    if (raw) {
      const image = nativeImage.createFromBuffer(
        Buffer.from(raw.data, "base64"),
      );
      if (!image.isEmpty())
        result = image
          .resize({ width: 144, height: 144, quality: "good" })
          .toDataURL();
    }
    if (artworkCache.size >= 300)
      artworkCache.delete(artworkCache.keys().next().value);
    artworkCache.set(media.path, result);
    return result;
  });
  handle("save", async (workspace, options = {}) => {
    const result = await request("save", { workspace });
    const data = await request("context");
    try {
      const file = await projectFiles.save(data.activeLibraryId, workspace, {
        automatic: true,
        createProject: options.createProject === true,
        onlyUnbound: options.onlyUnbound === true,
      });
      return { ...result, projectPath: file.path };
    } catch (error) {
      return { ...result, warning: error.message };
    }
  });
  handle("setClosePrompt", (enabled) => {
    closePrompt = enabled === true;
  });
  handle("closeSaveResult", (id, saved) => {
    if (closeSave?.id === id) closeSave.finish(saved === true);
  });
  handle("filesFolder", () => shell.openPath(projectFiles.root));
  handle("revealFile", (file) => {
    if (!writtenFiles.has(file)) throw new Error("File is not an app output.");
    shell.showItemInFolder(file);
  });
  handle("generate", (args) => request("generate", args));
  handle("selectDatabase", async () => {
    const result = await dialog.showOpenDialog(window, {
      title: "Import a DJ database",
      properties: ["openFile"],
      filters: [
        {
          name: "DJ databases and exports",
          extensions: ["xml", "csv", "tsv", "db", "sqlite", "pdb", "*"],
        },
      ],
    });
    if (result.canceled) return null;
    chosenFiles.add(result.filePaths[0]);
    return result.filePaths[0];
  });
  handle("selectLibraryFolder", async () => {
    const result = await dialog.showOpenDialog(window, {
      title: "Choose a USB drive or library folder",
      properties: ["openDirectory"],
    });
    if (result.canceled) return null;
    chosenFolders.add(result.filePaths[0]);
    return result.filePaths[0];
  });
  handle("discoverLibraries", async (folder) => {
    if (!chosenFolders.has(folder))
      throw new Error("Choose the folder using the picker.");
    const candidates = await request("discoverLibraries", { folder });
    for (const candidate of candidates) chosenFiles.add(candidate.path);
    return candidates;
  });
  handle("switchLibrary", (libraryId) => {
    if (typeof libraryId !== "string" || !/^[a-f0-9]{24}$/.test(libraryId))
      throw new Error("Invalid database selection.");
    artworkCache.clear();
    return request("switchLibrary", { libraryId });
  });
  handle("setLibraryHidden", (libraryId, hidden) => {
    if (
      typeof libraryId !== "string" ||
      !/^[a-f0-9]{24}$/.test(libraryId) ||
      typeof hidden !== "boolean"
    ) {
      throw new Error("Invalid database selection.");
    }
    artworkCache.clear();
    return request("setLibraryHidden", { libraryId, hidden });
  });
  handle("selectLists", async () => {
    const result = await dialog.showOpenDialog(window, {
      title: "Choose VirtualDJ MyLists",
      properties: ["openDirectory"],
    });
    if (result.canceled) return null;
    chosenFolders.add(result.filePaths[0]);
    return result.filePaths[0];
  });
  handle("import", (options) => {
    if (
      !chosenFiles.has(options.filePath) ||
      (options.listsPath && !chosenFolders.has(options.listsPath))
    )
      throw new Error("Choose the source using the file picker.");
    const { filePath, listsPath, pathMappings, sourceLabel } = options;
    return request("import", {
      filePath,
      listsPath,
      pathMappings,
      sourceLabel,
    });
  });
  handle("export", async ({ workspace, format, collectionId }) => {
    if (
      ![
        "txt",
        "csv",
        "m3u8",
        "vdjfolder",
        "crate",
        "json",
        "rekordbox",
      ].includes(format)
    )
      throw new Error("Unsupported format.");
    const { name, content, encoding, protectedRoots } = await request(
      "export",
      {
        workspace,
        format,
        collectionId,
      },
    );
    const extension = format === "rekordbox" ? "xml" : format;
    const result = await dialog.showSaveDialog(window, {
      title: "Export a new playlist",
      defaultPath: path.join(
        projectFiles.root,
        "Exports",
        `${projectFilename(name)}.${extension}`,
      ),
      filters: [{ name: format.toUpperCase(), extensions: [extension] }],
    });
    if (result.canceled) return { saved: false };
    const saved = await writeNew(
      result.filePath,
      content,
      encoding,
      protectedRoots,
    );
    writtenFiles.add(saved.path);
    return saved;
  });
  handle("saveProject", async ({ workspace, saveAs = false }) => {
    await request("validate", { workspace });
    const data = await request("context");
    let file;
    if (saveAs) {
      const result = await dialog.showSaveDialog(window, {
        title: "Save project as",
        defaultPath: path.join(
          projectFiles.root,
          "Projects",
          projectFilename(workspace.name) + ".craterelay.json",
        ),
        filters: [{ name: "Crate Relay project", extensions: ["json"] }],
        properties: ["createDirectory", "showOverwriteConfirmation"],
      });
      if (result.canceled) return { saved: false };
      file = result.filePath;
    }
    const saved = await projectFiles.save(data.activeLibraryId, workspace, {
      file,
      saveAs,
    });
    writtenFiles.add(saved.path);
    app.addRecentDocument(saved.path);
    return saved;
  });
  handle("newProject", async () => {
    const data = await request("context");
    await projectFiles.unbind(data.activeLibraryId);
  });
  handle("openProject", async () => {
    const result = await dialog.showOpenDialog(window, {
      title: "Open a Crate Relay project",
      defaultPath: path.join(projectFiles.root, "Projects"),
      properties: ["openFile"],
      filters: [{ name: "Crate Relay project", extensions: ["json"] }],
    });
    if (result.canceled) return null;
    const file = result.filePaths[0];
    const stat = await fs.stat(file);
    if (stat.size > 4 * 1024 * 1024) throw new Error("Project exceeds 4 MB.");
    const workspace = JSON.parse(await fs.readFile(file, "utf8"));
    const validated = await request("validate", { workspace });
    const data = await request("context");
    if (!data.activeLibraryId)
      throw new Error("Import a database before opening a project.");
    await projectFiles.bind(data.activeLibraryId, file);
    app.addRecentDocument(file);
    return { ...validated, projectPath: file };
  });
}
function saveBeforeClose(target) {
  return new Promise((resolve) => {
    if (target.isDestroyed() || target.webContents.isDestroyed()) {
      resolve(false);
      return;
    }
    const id = randomUUID();
    const timer = setTimeout(() => finish(false), 120000);
    function finish(saved) {
      clearTimeout(timer);
      closeSave = undefined;
      resolve(saved);
    }
    closeSave = {
      id,
      finish,
    };
    try {
      target.webContents.send("crate:closeSave", id);
    } catch {
      finish(false);
    }
  });
}
async function confirmClose(target, quit) {
  if (closeAttempt) {
    closeAttempt.quit ||= quit;
    return;
  }
  const attempt = { quit };
  closeAttempt = attempt;
  try {
    const { response } = await dialog.showMessageBox(target, {
      type: "question",
      title: "Crate Relay",
      message: "Save this set before closing?",
      detail: "Any changes already autosaved will be available next time.",
      buttons: ["Save", "Don’t Save", "Cancel"],
      defaultId: 0,
      cancelId: 2,
      noLink: true,
    });
    const approved =
      response === 1 || (response === 0 && (await saveBeforeClose(target)));
    if (approved && !target.isDestroyed()) {
      closingApproved = true;
      if (attempt.quit) app.quit();
      else target.close();
    }
  } catch (error) {
    closingApproved = false;
    console.error("Unable to close Crate Relay:", error.message);
  } finally {
    closeAttempt = undefined;
  }
}
function createWindow() {
  closePrompt = false;
  closingApproved = false;
  window = new BrowserWindow({
    width: 1500,
    height: 970,
    minWidth: 1100,
    minHeight: 720,
    title: "Crate Relay",
    backgroundColor: "#121315",
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    trafficLightPosition: { x: 20, y: 19 },
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  window.on("close", (event) => {
    if (!closePrompt || closingApproved) return;
    event.preventDefault();
    void confirmClose(window, false);
  });
  window.on("closed", () => (window = undefined));
  window.webContents.on("render-process-gone", () => {
    closePrompt = false;
    closeSave?.finish(false);
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  if (process.env.CRATE_DEV_URL && !app.isPackaged)
    window.loadURL(process.env.CRATE_DEV_URL);
  else window.loadFile(path.join(root, "dist/index.html"));
}
app.whenReady().then(async () => {
  nativeTheme.themeSource = "dark";
  startCore();
  const filesRoot = process.env.CRATE_USER_DATA
    ? path.join(app.getPath("userData"), "Files")
    : path.join(app.getPath("documents"), "Crate Relay");
  try {
    projectFiles = await new ProjectFiles(
      filesRoot,
      path.join(app.getPath("userData"), "project-files.json"),
    ).init();
  } catch (error) {
    console.warn("Using app storage for project files:", error.message);
    projectFiles = await new ProjectFiles(
      path.join(app.getPath("userData"), "Files"),
      path.join(app.getPath("userData"), "project-files.json"),
    ).init();
  }
  register();
  const command = (name) => () =>
    window?.webContents.send("crate:command", name);
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(process.platform === "darwin" ? [{ role: "appMenu" }] : []),
      {
        label: "File",
        submenu: [
          {
            id: "new-project",
            label: "New Set",
            accelerator: "CmdOrCtrl+N",
            click: command("new"),
          },
          {
            id: "open-project",
            label: "Open…",
            accelerator: "CmdOrCtrl+O",
            click: command("open"),
          },
          {
            id: "save-project",
            label: "Save",
            accelerator: "CmdOrCtrl+S",
            click: command("save"),
          },
          {
            id: "save-project-as",
            label: "Save As…",
            accelerator: "CmdOrCtrl+Shift+S",
            click: command("saveAs"),
          },
          { type: "separator" },
          {
            label: "Export…",
            accelerator: "CmdOrCtrl+E",
            click: command("export"),
          },
          {
            label: "Show Crate Relay Folder",
            click: () => shell.openPath(projectFiles.root),
          },
          { type: "separator" },
          process.platform === "darwin" ? { role: "close" } : { role: "quit" },
        ],
      },
      { role: "editMenu" },
      { role: "viewMenu" },
      { role: "windowMenu" },
    ]),
  );
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
app.on("before-quit", (event) => {
  if (!window || !closePrompt || closingApproved) return;
  event.preventDefault();
  void confirmClose(window, true);
});
app.on("will-quit", () => core?.kill());
