"use strict";

// The Actions grid's "Export shortcuts" card: writes the grid shortcuts recorded in
// gridConfig.keybindings to an HTML table in a temporary file and opens it. Only grid
// root chords are listed, not every shortcut. Returns the file's path.
function exportShortcutsHtml(api, grids) {
  if (!api || !api.fs || typeof api.fs.tempFile !== "function" ||
      !api.urlevent || typeof api.urlevent.openURL !== "function") {
    throw new Error("Hammerspoon 2 filesystem and URL APIs are required");
  }
  const escapeHtml = value => String(value == null ? "" : value).replace(/[&<>\"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
  })[ch]);
  const rows = grids.map(grid => `<tr><td>${escapeHtml(grid.modifier)}</td><td>${escapeHtml(grid.key)}</td><td>${escapeHtml(grid.name)}</td><td>${escapeHtml(grid.description)}</td></tr>`).join("\n");
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Known Hammerspoon 2 Grid Shortcuts (Partial)</title><style>body{font:15px -apple-system,BlinkMacSystemFont,sans-serif;margin:2rem;color:#222}table{border-collapse:collapse;width:100%}th,td{border:1px solid #bbb;padding:.5rem;text-align:left}th{background:#eee}.note{color:#555}</style></head><body><h1>Known Hammerspoon 2 Grid Shortcuts</h1><p class="note">Partial list: only v2 grid triggers currently recorded in this config are shown; this is not a complete v1 or system-wide shortcut list.</p><table><thead><tr><th>Modifier</th><th>Key</th><th>Grid</th><th>Description</th></tr></thead><tbody>${rows || "<tr><td colspan=\"4\">No grid shortcuts are currently registered.</td></tr>"}</tbody></table></body></html>`;
  const file = api.fs.tempFile("hs2-grid-shortcuts");
  if (!file || typeof file.write !== "function" || typeof file.rename !== "function" || typeof file.close !== "function") {
    throw new Error("Could not create an Hammerspoon 2 shortcuts export file");
  }
  let htmlPath = null;
  let exportReady = false;
  try {
    if (!file.write(html)) throw new Error("Could not write the shortcuts export");
    const targetPath = `${file.path}.html`;
    if (!file.rename(targetPath)) throw new Error("Could not name the shortcuts export");
    htmlPath = targetPath;
    if (!file.close()) throw new Error(`Could not close the shortcuts export at ${htmlPath}`);
    exportReady = true;
    const encodedPath = htmlPath.split("/").map(encodeURIComponent).join("/");
    if (!api.urlevent.openURL(`file://${encodedPath}`)) {
      throw new Error(`Could not open the shortcuts export; the file remains at ${htmlPath}`);
    }
    return htmlPath;
  } catch (error) {
    if (!exportReady) {
      try { file.close(); } catch (_) {}
      let removed = false;
      try { removed = file.remove(); } catch (_) {}
      if (!removed && typeof file.path === "string") {
        throw new Error(`${error.message || error}; temporary file may remain at ${file.path}`);
      }
    }
    throw error;
  }
}

module.exports = { exportShortcutsHtml };
