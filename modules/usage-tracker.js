'use strict';

const APP_SUPPORT_RELATIVE_PATH = 'Library/Application Support/Hammerspoon 2';

function getLogPath(hs = globalThis.hs) {
  if (!hs || !hs.fs || typeof hs.fs.homeDirectory !== 'function') return null;
  const home = hs.fs.homeDirectory();
  if (typeof home !== 'string' || !home) return null;
  const prefix = home.endsWith('/') ? home.slice(0, -1) : home;
  const root = `${prefix}/${APP_SUPPORT_RELATIVE_PATH}`;
  return { directory: root, file: `${root}/usage.jsonl` };
}

// Best-effort usage log, stored separately from the untouched v1 config/log.
function record(grid, key, description) {
  const hs = globalThis.hs;
  if (!hs || !hs.fs || typeof hs.fs.mkdir !== 'function' || typeof hs.fs.append !== 'function') {
    console.warn('[UsageTracker] Hammerspoon filesystem append API unavailable');
    return false;
  }
  const paths = getLogPath(hs);
  if (!paths) {
    console.warn('[UsageTracker] Could not resolve the v2 Application Support directory');
    return false;
  }
  const entry = {
    ts: Math.floor(Date.now() / 1000),
    grid: String(grid),
    key: String(key),
    desc: description == null ? '' : String(description),
  };
  if (!hs.fs.mkdir(paths.directory)) {
    console.warn('[UsageTracker] Could not create the v2 Application Support directory');
    return false;
  }
  const ok = hs.fs.append(paths.file, `${JSON.stringify(entry)}\n`);
  if (!ok) console.warn('[UsageTracker] Could not append usage entry');
  return ok;
}

function instrumentRows(grid, rows) {
  if (!Array.isArray(rows)) return rows;
  for (const row of rows) {
    if (!Array.isArray(row)) continue;
    for (const action of row) {
      if (!action || !action.key || !Array.isArray(action.classes) ||
          action.classes.includes('empty') || action.classes.includes('no-key') || action.submenu ||
          typeof action.handler !== 'function' || action.__usageTrackedFor === grid) continue;
      const original = action.handler;
      action.handler = function (...args) {
        record(grid, action.key, action.description);
        return original.apply(this, args);
      };
      action.__usageTrackedFor = grid;
    }
  }
  return rows;
}

module.exports = { record, instrumentRows, getLogPath };
