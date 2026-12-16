const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld(
  "crate",
  Object.freeze({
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
    importLibrary: (options) => ipcRenderer.invoke("crate:import", options),
    exportSet: (workspace, format) =>
      ipcRenderer.invoke("crate:export", { workspace, format }),
    saveProject: (workspace) =>
      ipcRenderer.invoke("crate:saveProject", workspace),
    openProject: () => ipcRenderer.invoke("crate:openProject"),
    generate: (request) => ipcRenderer.invoke("crate:generate", request),
  }),
);
