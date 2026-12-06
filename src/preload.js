const { contextBridge, ipcRenderer, webUtils } = require("electron");

const themeArg = process.argv.find((arg) => arg.startsWith("--reprokit-theme="));

contextBridge.exposeInMainWorld("reprokit", {
  initialTheme: themeArg ? themeArg.split("=")[1] : "dark",
  setTheme: (theme) => ipcRenderer.invoke("set-theme", theme),
  onThemeChange: (callback) => {
    const listener = (_event, theme) => callback(theme);
    ipcRenderer.on("theme-changed", listener);
    return () => ipcRenderer.removeListener("theme-changed", listener);
  },
  selectFiles: (options) => ipcRenderer.invoke("select-files", options),
  expandPaths: (payload) => ipcRenderer.invoke("expand-paths", payload),
  selectFolder: () => ipcRenderer.invoke("select-folder"),
  getDefaultOutput: () => ipcRenderer.invoke("get-default-output"),
  processImages: (payload) => ipcRenderer.invoke("process-images", payload),
  applyEffect: (payload) => ipcRenderer.invoke("apply-effect", payload),
  copySource: (payload) => ipcRenderer.invoke("copy-source", payload),
  makeIcons: (payload) => ipcRenderer.invoke("make-icons", payload),
  cleanSvg: (payload) => ipcRenderer.invoke("clean-svg", payload),
  darkroom: (channel, payload) => ipcRenderer.invoke(`darkroom-${channel}`, payload),
  onDarkroomEvent: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on("darkroom-event", listener);
    return () => ipcRenderer.removeListener("darkroom-event", listener);
  },
  // Markdown writer (Dev): one invoke per md-* channel.
  markdown: (channel, payload) => ipcRenderer.invoke(`md-${channel}`, payload),
  // Glossary and Builder (Style Foundry): one invoke per sf-* channel, plus model streaming events.
  styleFoundry: (channel, payload) => ipcRenderer.invoke(`sf-${channel}`, payload),
  onStyleFoundryEvent: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on("sf-event", listener);
    return () => ipcRenderer.removeListener("sf-event", listener);
  },
  extractPalette: (payload) => ipcRenderer.invoke("extract-palette", payload),
  inspectImages: (payload) => ipcRenderer.invoke("inspect-images", payload),
  fileInfo: (payload) => ipcRenderer.invoke("file-info", payload),
  previewRename: (payload) => ipcRenderer.invoke("preview-rename", payload),
  applyRename: (payload) => ipcRenderer.invoke("apply-rename", payload),
  inspectFonts: (payload) => ipcRenderer.invoke("inspect-fonts", payload),
  convertFonts: (payload) => ipcRenderer.invoke("convert-fonts", payload),
  createContactSheet: (payload) => ipcRenderer.invoke("create-contact-sheet", payload),
  contactFramePreview: (payload) => ipcRenderer.invoke("contact-frame-preview", payload),
  createHandoffPack: (payload) => ipcRenderer.invoke("create-handoff-pack", payload),
  writeMetadata: (payload) => ipcRenderer.invoke("write-metadata", payload),
  exiftoolStatus: (payload) => ipcRenderer.invoke("exiftool-status", payload),
  locateExiftool: () => ipcRenderer.invoke("locate-exiftool"),
  washerInspect: (payload) => ipcRenderer.invoke("washer-inspect", payload),
  washerWash: (payload) => ipcRenderer.invoke("washer-wash", payload),
  thumbnail: (payload) => ipcRenderer.invoke("thumbnail", payload),
  copyText: (text) => ipcRenderer.invoke("copy-text", text),
  revealPath: (filePath) => ipcRenderer.invoke("reveal-path", filePath),
  openFolder: (folderPath) => ipcRenderer.invoke("open-folder", folderPath),
  pathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return "";
    }
  },
  onMenuCommand: (callback) => {
    const listener = (_event, command) => callback(command);
    ipcRenderer.on("menu-command", listener);
    return () => ipcRenderer.removeListener("menu-command", listener);
  }
});
