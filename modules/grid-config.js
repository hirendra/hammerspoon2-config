// Centralized GridCraft configuration for all grids (Hammerspoon 2).
// Importing this module is inert; call init() explicitly to run read-only checks.
const M = {};
// Grids open on the screen under the pointer (hs.mouse.getCurrentScreen()).
// Match Hammerspoon 1 GridCraft's 64px image/SVG elements by default.
M.standardConfig = { animationMs: 50, displayScreen: "mouse", iconSize: 64 };
M.createGridConfig = function (gridCraft) {
  const spoon = gridCraft || (typeof hs !== "undefined" && hs.spoons && hs.spoons.GridCraft);
  if (!spoon || !spoon.Configuration || typeof spoon.Configuration.new !== "function") {
    throw new Error("GridCraft Configuration API is unavailable; pass the injected GridCraft API");
  }
  const config = spoon.Configuration.new();
  config.animationMs = M.standardConfig.animationMs;
  config.displayScreen = M.standardConfig.displayScreen;
  config.iconSize = M.standardConfig.iconSize;
  return config;
};
M.hotkeys = { hyper: ["cmd", "shift", "ctrl", "alt"], super: ["ctrl", "cmd", "alt"] };
// Metadata-only registry; recording a grid does not bind or activate a hotkey.
M.keybindings = {
  grids: [],
  registerGrid(modifier, key, name, description) {
    const existing = this.grids.find(grid => grid.modifier === modifier && grid.key === key);
    if (existing) {
      existing.name = name;
      existing.description = description;
      return existing;
    }
    const grid = { modifier, key, name, description };
    this.grids.push(grid);
    return grid;
  },
};

// Personal settings (paths, macros, apps, menu-bar items) live in config/user.js.
const settings = require("../config/index.js");
M.settings = settings;
M.paths = settings.paths;
M.keyboardMaestro = settings.keyboardMaestro;
M.apps = settings.apps;
// The Thaw grid's curated item list and key map (Thaw supplies the live IDs).
M.thaw = settings.menuBar;
M.dependencies = { zoxide: settings.tools.zoxide };
M.folders = settings.folders;
M.folderRefreshSeconds = settings.folderRefreshSeconds;

function exists(path) {
  if (typeof hs === "undefined" || !hs.fs || typeof hs.fs.exists !== "function") {
    throw new Error("Hammerspoon 2 hs.fs.exists API is unavailable");
  }
  return hs.fs.exists(path);
}
M.validatePaths = function () {
  const missing = [];
  if (!exists(M.paths.scripts)) missing.push(`Scripts directory: ${M.paths.scripts}`);
  for (const script of [M.paths.safari_things]) {
    if (!exists(script)) missing.push(`Script: ${script}`);
  }
  return missing;
};
M.validateApps = function () {
  const missing = [];
  for (const appPath of [M.apps.devonthink, M.apps.things, M.apps.hammerspoon]) {
    if (!exists(appPath)) missing.push(`Application: ${appPath}`);
  }
  return missing;
};
M.validateDependencies = function () {
  return exists(M.dependencies.zoxide) ? [] : ["zoxide not found - folder navigation will use fallback"];
};
M.init = function () {
  const pathIssues = M.validatePaths();
  const appIssues = M.validateApps();
  const depWarnings = M.validateDependencies();
  const hasErrors = pathIssues.length > 0 || appIssues.length > 0;
  const hasWarnings = depWarnings.length > 0;
  if (hasErrors || hasWarnings) {
    let message = "";
    if (hasErrors) message += "Configuration Issues Found:\n" + [...pathIssues, ...appIssues].map(x => `  • ${x}\n`).join("");
    if (hasWarnings) message += "Dependency Warnings:\n" + depWarnings.map(x => `  • ${x}\n`).join("");
    // Hammerspoon 2 api.json has no hs.alert API; report via console only.
    if (typeof console !== "undefined" && console.log) console.log(message);
  } else if (typeof console !== "undefined" && console.log) {
    console.log("Grid configuration validation passed");
  }
};
module.exports = M;
