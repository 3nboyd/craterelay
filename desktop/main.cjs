const {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  Menu,
  protocol,
  nativeTheme,
  nativeImage,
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
async function writeNew(filePath, content) {
  await fs.writeFile(filePath, content, { encoding: "utf8", flag: "wx" });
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
  handle("save", (workspace) => request("save", { workspace }));
  handle("generate", (args) => request("generate", args));
  handle("selectDatabase", async () => {
    const result = await dialog.showOpenDialog(window, {
      title: "Import a DJ database",
      properties: ["openFile"],
      filters: [
        {
          name: "DJ databases and exports",
          extensions: ["xml", "csv", "tsv", "db", "pdb", "*"],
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
    return request("import", options);
  });
  handle("export", async ({ workspace, format }) => {
    if (!["txt", "m3u8", "vdjfolder", "json", "rekordbox"].includes(format))
      throw new Error("Unsupported format.");
    const { content } = await request("export", { workspace, format });
    const extension = format === "rekordbox" ? "xml" : format;
    const result = await dialog.showSaveDialog(window, {
      title: "Export a new playlist",
      defaultPath: `${workspace.name.replace(/[^\p{L}\p{N} _-]/gu, "").slice(0, 80) || "My set"}.${extension}`,
      filters: [{ name: format.toUpperCase(), extensions: [extension] }],
    });
    if (result.canceled) return { saved: false };
    return writeNew(result.filePath, content);
  });
  handle("saveProject", async (workspace) => {
    await request("validate", { workspace });
    const result = await dialog.showSaveDialog(window, {
      title: "Save a project copy",
      defaultPath: "My set.craterelay.json",
      filters: [{ name: "Crate Relay project", extensions: ["json"] }],
    });
    if (result.canceled) return { saved: false };
    return writeNew(result.filePath, JSON.stringify(workspace, null, 2) + "\n");
  });
  handle("openProject", async () => {
    const result = await dialog.showOpenDialog(window, {
      title: "Open a Crate Relay project",
      properties: ["openFile"],
      filters: [{ name: "Crate Relay project", extensions: ["json"] }],
    });
    if (result.canceled) return null;
    const file = result.filePaths[0];
    const stat = await fs.stat(file);
    if (stat.size > 4 * 1024 * 1024) throw new Error("Project exceeds 4 MB.");
    const workspace = JSON.parse(await fs.readFile(file, "utf8"));
    return request("validate", { workspace });
  });
}
function createWindow() {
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
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  if (process.env.CRATE_DEV_URL && !app.isPackaged)
    window.loadURL(process.env.CRATE_DEV_URL);
  else window.loadFile(path.join(root, "dist/index.html"));
}
app.whenReady().then(() => {
  nativeTheme.themeSource = "dark";
  startCore();
  register();
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: "appMenu" },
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
app.on("before-quit", () => core?.kill());
