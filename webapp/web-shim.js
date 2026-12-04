window.reprokitDesignMode = true;

const designFiles = {
  images: [
    "/Volumes/Photography/finals/diego-de-nicola-airborne-grain-geometry.jpg",
    "/Volumes/Photography/finals/diego-de-nicola-bridge-street-grain-geometry.jpg",
    "/Volumes/Photography/finals/diego-de-nicola-city-tunnel-grain-geometry.jpg"
  ],
  fonts: ["/Library/Fonts/JetBrainsMono-Bold.ttf", "/Library/Fonts/IBMPlexMono-Regular.otf"],
  json: ["/Volumes/Production Resources/Figma/reprokit-design-system-figma-export.json"],
  all: [
    "/Client delivery/images/homepage-main.webp",
    "/Client delivery/fonts/JetBrainsMono.woff",
    "/Client delivery/docs/production-notes.pdf"
  ]
};

function filesForKind(kind) {
  return designFiles[kind] || designFiles.all;
}

window.reprokit = {
  selectFiles: async (options = {}) => filesForKind(options.kind || "all"),
  expandPaths: async (payload = {}) => payload.paths || [],
  selectFolder: async () => "/Users/diego/Pictures/ReproKit Output",
  getDefaultOutput: async () => "/Users/diego/Pictures/ReproKit Output",
  processImages: async (payload = {}) => ({
    outputDir: payload.outputDir,
    results: (payload.files || []).flatMap((filePath) => [
      {
        inputPath: filePath,
        outputPath: filePath.replace(/\.[^.]+$/, "-ddnc-main-desktop.webp"),
        ok: true,
        saved: 785 * 1024,
        dimensions: "528 x 793",
        variant: "DDNC main desktop"
      },
      {
        inputPath: filePath,
        outputPath: filePath.replace(/\.[^.]+$/, "-ddnc-main-mobile.webp"),
        ok: true,
        saved: 798 * 1024,
        dimensions: "360 x 541",
        variant: "DDNC main mobile"
      },
      {
        inputPath: filePath,
        outputPath: filePath.replace(/\.[^.]+$/, "-ddnc-thumbnail.webp"),
        ok: true,
        saved: 803 * 1024,
        dimensions: "275 x 305",
        variant: "DDNC product thumbnail"
      }
    ])
  }),
  extractPalette: async () => ({
    colors: [
      { name: "color-01", hex: "#912116", rgb: "rgb(145, 33, 22)" },
      { name: "color-02", hex: "#918F93", rgb: "rgb(145, 143, 147)" },
      { name: "color-03", hex: "#DDDDDB", rgb: "rgb(221, 221, 219)" },
      { name: "color-04", hex: "#36A9A1", rgb: "rgb(54, 169, 161)" }
    ]
  }),
  inspectImages: async (payload = {}) =>
    (payload.files || []).map((filePath) => ({
      name: filePath.split("/").pop(),
      width: 4096,
      height: 6144,
      format: "tiff",
      space: "srgb",
      sizeLabel: "182 MB",
      camera: "Mamiya 645 Pro",
      lens: "Sekor C 80mm",
      aperture: "f/2.8",
      exposure: "1/125",
      iso: "ISO 400"
    })),
  previewRename: async (payload = {}) =>
    (payload.files || []).map((filePath, index) => ({
      inputPath: filePath,
      from: filePath.split("/").pop(),
      to: `reprokit-export-${String(index + 1).padStart(2, "0")}.png`
    })),
  applyRename: async (payload = {}) =>
    (payload.files || []).map((filePath, index) => ({
      inputPath: filePath,
      outputPath: `/Design exports/reprokit-export-${String(index + 1).padStart(2, "0")}.png`,
      from: filePath.split("/").pop(),
      to: `reprokit-export-${String(index + 1).padStart(2, "0")}.png`,
      ok: true
    })),
  inspectFonts: async (payload = {}) =>
    (payload.files || []).map((filePath) => ({
      path: filePath,
      name: filePath.split("/").pop(),
      family: filePath.includes("IBM") ? "IBM Plex Mono" : "JetBrains Mono",
      style: filePath.includes("Bold") ? "Bold" : "Regular",
      fullName: filePath.includes("IBM") ? "IBM Plex Mono Regular" : "JetBrains Mono Bold",
      weight: filePath.includes("Bold") ? "700" : "400",
      format: filePath.endsWith(".otf") ? "otf" : "ttf",
      sizeLabel: "142 KB",
      css: "@font-face {\n  font-family: 'JetBrains Mono';\n  src: url('./JetBrainsMono-Bold.woff') format('woff');\n  font-weight: 700;\n  font-style: normal;\n  font-display: swap;\n}"
    })),
  convertFonts: async (payload = {}) => ({
    outputDir: payload.outputDir,
    results: (payload.files || []).map((filePath) => ({
      inputPath: filePath,
      outputPath: filePath.replace(/\.[^.]+$/, ".woff"),
      ok: true,
      sizeLabel: "98 KB"
    }))
  }),
  createContactSheet: async (payload = {}) => ({
    ok: true,
    outputPath: `${payload.outputDir || "/Users/diego/Pictures/ReproKit Output"}/contact-sheet.png`
  }),
  createHandoffPack: async (payload = {}) => ({
    ok: true,
    outputPath: `${payload.outputDir || "/Users/diego/Pictures/ReproKit Output"}/Client-Handoff.zip`,
    folderPath: `${payload.outputDir || "/Users/diego/Pictures/ReproKit Output"}/Client-Handoff`
  }),
  extractFigma: async (payload = {}) => ({
    outputDir: payload.outputDir,
    results: [
      {
        inputPath: (payload.files || [])[0] || "figma-export.json",
        outputPath: `${payload.outputDir || "/Users/diego/Pictures/ReproKit Output"}/figma-extract`,
        ok: true,
        outputs: ["figma-tokens.css", "figma-report.txt", "figma-clean.json", "icons"],
        summary: { fileName: "ReproKit Design System", pageCount: 2, nodeCount: 128, colors: 12, typography: 6, numbers: 8, effects: 2, icons: 14 },
        preview: {
          colors: [
            { cssName: "--color-brand-primary-light", hex: "#36A9A1", mode: "Light", collection: "Brand", name: "Primary" },
            { cssName: "--color-paper-base", hex: "#E8D8B8", mode: "Default", collection: "Brand", name: "Paper" }
          ],
          typography: [{ name: "Heading / Large", family: "JetBrains Mono", style: "Bold", size: 82, lineHeight: "86px", letterSpacing: "0.26px" }],
          css: ":root {\n  --color-brand-primary-light: #36A9A1;\n  --color-paper-base: #E8D8B8;\n  --type-heading-large-font-family: \"JetBrains Mono\";\n  --type-heading-large-font-size: 82px;\n}"
        }
      }
    ]
  }),
  writeMetadata: async (payload = {}) => ({ ok: true, results: (payload.files || []).map((filePath) => ({ inputPath: filePath, ok: true })) }),
  revealPath: async () => true,
  openFolder: async () => true,
  pathForFile: (file) => file?.name || "",
  onMenuCommand: () => () => {}
};
