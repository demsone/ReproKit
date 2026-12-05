// Runs before first paint so a saved light theme never flashes dark.
document.documentElement.dataset.theme = window.reprokit?.initialTheme === "light" ? "light" : "dark";
