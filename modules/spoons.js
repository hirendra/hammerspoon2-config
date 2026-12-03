'use strict';

// Inventory of every Hammerspoon 1 Spoon the active v1 configuration used, and
// where it ended up in Hammerspoon 2.
//
// This file replaces an earlier free-text audit that had drifted out of date: it
// still described Spoons as unported after they had been migrated. Making the
// inventory data rather than prose means it can be asserted against the Spoons/
// directory, so the two cannot silently diverge again.
//
// Scope: only Spoons reachable from the live v1 config (`init.lua` plus the modules
// it loads). Spoons that exist in `~/.hammerspoon/Spoons/` but are referenced only
// from `archive/` — ClipShow, CountDown, HSearch, RecursiveBinder, WindowSigils,
// AClock, FnMate and the rest — are out of scope and are listed under `notUsed`.
//
// Importing this file is inert; it is data and a validator, nothing else.

// Every v1 Spoon that is now a self-contained `.spoon2` bundle under ../Spoons.
// `bundle` is the directory name; `v1` records what loaded it in Hammerspoon 1;
// `facade` is the config-level import path kept for existing callers, if any.
const migrated = {
  GridCraft: {
    bundle: 'GridCraft.spoon2',
    v1: 'init.lua — Install:andUse("GridCraft"); 13 grid definitions',
    facade: null,
    notes: 'Canvas + hs.hotkey.createModal port. Icon SVG rendering is a fallback; '
      + 'displayScreen="mouse" uses hs.mouse.getCurrentScreen().',
  },
  ModalMgr: {
    bundle: 'ModalMgr.spoon2',
    v1: 'init.lua — supervisor:bind() for Super+A/W//',
    facade: './super-hotkeys.js',
    notes: 'Framework only, as in v1: the Spoon owns chord guards and lifecycle, the action '
      + 'bodies are injected by the caller. Not a Lua API compatibility shim.',
  },
  Coffee: {
    bundle: 'Coffee.spoon2',
    v1: 'init.lua — durations = {15,30,60,120,300}; spoon.Coffee:start()',
    facade: './coffee.js',
    notes: 'Full v1 parity: menubar countdown, duration menu, persistence, power watchers. '
      + 'Replaces the earlier 50-line Caffeine.spoon2, which had none of those.',
  },
  WinWin: {
    bundle: 'WinWin.spoon2',
    v1: 'resizegrid.lua',
    facade: '../grids/resize.js',
    notes: 'Action library plus the Hyper+R grid; owns no standing hotkey of its own.',
  },
  Layouts: {
    bundle: 'Layouts.spoon2',
    v1: 'layoutsgrid.lua',
    facade: '../grids/layouts.js',
    notes: 'Reads and writes ~/.hammerspoon2/layouts.json.',
  },
  MiroWindowsManager: {
    bundle: 'MiroWindowsManager.spoon2',
    v1: 'windowmgmt.lua — Hyper+arrows, Hyper+F',
    facade: './window.js',
    notes: 'v1 used hs.grid, which v2 does not expose; the 24x24 grid and v1 half-margin '
      + 'boundary compensation are reimplemented on hs.window + HSRect.',
  },
  WindowScreenLeftAndRight: {
    bundle: 'WindowScreenLeftAndRight.spoon2',
    v1: 'windowmgmt.lua — Cmd+Ctrl+Left/Right',
    facade: './window.js',
    notes: 'Preserves the normalised frame across displays. v2 has no equivalent of v1 '
      + 'moveOneScreenWest/East adjacency placement, so mismatched aspect ratios rescale.',
  },
  GridTile: {
    bundle: 'GridTile.spoon2',
    v1: 'init.lua — hs.loadSpoon("GridTile"); spoon.GridTile:start()',
    facade: './grid-tile.js',
    notes: 'Unmodified F18, which Karabiner emits for a double-tap of F3. v1 8x5 labels kept '
      + 'verbatim, including v1 duplicate uppercase I.',
  },
  KSheet: {
    bundle: 'KSheet.spoon2',
    v1: 'modules/cheatsheetM.lua — Alt+S',
    facade: './hotkey-cheatsheet.js',
    notes: 'Frontmost app menu shortcuts read from the accessibility tree (AXMenuItemCmdChar/'
      + 'Glyph/Modifiers) and shown in an hs.ui.webview sheet; started at load.',
  },
  WiFiTransitions: {
    bundle: 'WiFiTransitions.spoon2',
    v1: 'init.lua + modules/firewall.lua — actOnNilTransitions, SSID callback',
    facade: null,
    notes: 'Started at load by init.js; each Wi-Fi change runs the firewall pass '
      + '(modules/firewall.js), which refreshes the location.',
  },
  FadeLogo: {
    bundle: 'FadeLogo.spoon2',
    v1: 'init.lua — Install:andUse("FadeLogo", { run_time = 1.0 })',
    facade: null,
    notes: 'Startup cosmetic, now started at the end of init.js with runTime 1.0 to match v1, '
      + 'so the logo shows on every launch and reload. Guarded and last, so a failure costs '
      + 'no hotkey; the outcome is readable at globalThis.startupLogo.',
  },
  Clipboard: {
    bundle: 'Clipboard.spoon2',
    v1: 'none: new in Hammerspoon 2',
    facade: null,
    notes: 'Clipboard history at Super+V as a GridCraft grid, a key per entry and Clear all '
      + 'on the last row. Replaced a short trial of hs_clipboard-gt (dmgerman/hammer2spoons).',
  },
};

// v1 Spoons deliberately not carried over, with the reason. Recorded so that
// "missing" is distinguishable from "decided against".
const notPorted = {
  SpoonInstall: 'v1 install infrastructure. Hammerspoon 2 has no Spoon repository or '
    + 'discovery mechanism, and Spoons here are vendored into ../Spoons directly.',
  VimMode: 'Commented out in v1 init.lua (line 133) and therefore not part of the active '
    + 'configuration at migration time.',
};

// Present in ~/.hammerspoon/Spoons/ but referenced only from archive/, so never
// part of the active v1 configuration.
const notUsed = [
  'AClock', 'AppLauncher', 'ArrangeDesktop', 'BingDaily', 'Calendar', 'CircleClock',
  'ClipShow', 'CountDown', 'DismissNotifications', 'FnMate', 'HCalendar', 'HSaria2',
  'HSearch', 'HSKeybindings', 'MountedVolumes', 'MouseCircle', 'MoveSpaces',
  'RecursiveBinder', 'ReloadConfiguration', 'SpeedMenu', 'TimeFlow',
  'TimeMachineProgress', 'UnsplashZ', 'URLDispatcher', 'WindowGrid', 'WindowSigils',
];

/**
 * Checks this inventory against what is actually on disk.
 *
 * Returns findings instead of throwing, so a caller can log them without taking the
 * config down over a documentation drift.
 *
 * @param {object} [options]
 * @param {object} [options.fs] Node `fs`-like object exposing readdirSync/existsSync.
 * @param {string} [options.spoonsDir] Absolute path to the Spoons directory.
 * @returns {{missing: string[], undocumented: string[]}}
 *   `missing`: inventoried bundles absent from disk.
 *   `undocumented`: bundles on disk that this inventory does not describe.
 */
function verify({ fs = require('node:fs'), spoonsDir = `${__dirname}/../Spoons` } = {}) {
  const onDisk = fs.readdirSync(spoonsDir, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && entry.name.endsWith('.spoon2'))
    .map(entry => entry.name);
  const inventoried = Object.values(migrated).map(entry => entry.bundle);
  return {
    missing: inventoried.filter(bundle => !onDisk.includes(bundle)),
    undocumented: onDisk.filter(bundle => !inventoried.includes(bundle)),
  };
}

module.exports = { migrated, notPorted, notUsed, verify };
