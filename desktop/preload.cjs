const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld(
  "crate",
  Object.freeze({
    platform: process.platform,
    onCommand: (callback) => {
      const listener = (_event, command) => {
        if (["open", "save", "saveAs", "export"].includes(command))
          callback(command);
      };
      ipcRenderer.on("crate:command", listener);
      return () => ipcRenderer.removeListener("crate:command", listener);
    },
    filesFolder: () => ipcRenderer.invoke("crate:filesFolder"),
    revealFile: (file) => ipcRenderer.invoke("crate:revealFile", file),
    load: () => ipcRenderer.invoke("crate:load"),
    artwork: (trackId) => ipcRenderer.invoke("crate:artwork", trackId),
    preferences: (preferences) =>
      ipcRenderer.invoke("crate:preferences", preferences),
    preview: (trackId) => ipcRenderer.invoke("crate:preview", trackId),
    locateAudio: (trackId) => ipcRenderer.invoke("crate:locateAudio", trackId),
    save: (workspace) => ipcRenderer.invoke("crate:save", workspace),
    selectDatabase: () => ipcRenderer.invoke("crate:selectDatabase"),
    selectLists: () => ipcRenderer.invoke("crate:selectLists"),
    selectLibraryFolder: () => ipcRenderer.invoke("crate:selectLibraryFolder"),
    discoverLibraries: (folder) =>
      ipcRenderer.invoke("crate:discoverLibraries", folder),
    switchLibrary: (libraryId) =>
      ipcRenderer.invoke("crate:switchLibrary", libraryId),
    setLibraryHidden: (libraryId, hidden) =>
      ipcRenderer.invoke("crate:setLibraryHidden", libraryId, hidden),
    importLibrary: (options) => ipcRenderer.invoke("crate:import", options),
    exportSet: (workspace, format, collectionId) =>
      ipcRenderer.invoke("crate:export", { workspace, format, collectionId }),
    saveProject: (workspace, saveAs = false) =>
      ipcRenderer.invoke("crate:saveProject", { workspace, saveAs }),
    openProject: () => ipcRenderer.invoke("crate:openProject"),
    generate: (request) => ipcRenderer.invoke("crate:generate", request),
  }),
);
