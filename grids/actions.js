'use strict';

// Actions grid (Hyper+A). Its cards come from config/user.js (`actionsGrid`).
// Construction is inert; handlers run only when a card is picked.
const { requireGridCraft, isGridAction } = require('../modules/grid-cards.js');

function createActionsGrid({ GridCraft, gridConfig, musicApp, jumpActions, coffee, integrations = {} } = {}) {
  requireGridCraft(GridCraft, ['Grid.new', 'Action.new', 'Icon.phosphor', 'Icon.fromMacIcon', 'Icon.fileContents']);
  if (!gridConfig || !gridConfig.hotkeys || !gridConfig.hotkeys.hyper ||
      typeof gridConfig.createGridConfig !== 'function') {
    throw new TypeError('gridConfig hotkeys.hyper and createGridConfig are required');
  }
  if (!gridConfig.folders || ['comics', 'downloads', 'code', 'desktop'].some(
    key => typeof gridConfig.folders[key] !== 'string' || !gridConfig.folders[key]
  )) {
    throw new TypeError('Comics, Downloads, Code, and Desktop folder paths are required');
  }

  const hs = globalThis.hs;
  const rows = [];
  const notify = require('../modules/notify.js').notifier(hs, 'Hammerspoon', 'Actions Grid');
  const action = (key, description, icon, handler) => GridCraft.Action.new({ key, description, icon, handler });
  const empty = key => GridCraft.Action.new({ key, empty: true });

  function runTask(executable, args, label) {
    if (!hs || !hs.task || typeof hs.task.runAsync !== 'function') {
      notify(`${label}: hs.task.runAsync is unavailable`);
      return false;
    }
    return Promise.resolve().then(() => hs.task.runAsync(executable, args, {})).then(result => {
      if (result && result.exitCode === 0) return true;
      notify(`${label} failed${result && result.stderr ? `: ${result.stderr}` : ''}`);
      return false;
    }).catch(error => {
      notify(`${label} failed: ${String(error)}`);
      return false;
    });
  }

  function runConfiguredScript(path, label) {
    if (typeof path !== 'string' || !path) {
      notify(`${label}: no configured script path`);
      return false;
    }
    try {
      if (!hs || !hs.fs || typeof hs.fs.exists !== 'function' || !hs.fs.exists(path)) {
        notify(`${label}: script not found at ${path}`);
        return false;
      }
    } catch (error) {
      notify(`${label}: could not verify script path (${String(error)})`);
      return false;
    }
    return runTask(path, [], label);
  }

  function openMacro(url, label) {
    if (typeof url !== 'string' || !url || !hs || !hs.urlevent || typeof hs.urlevent.openURL !== 'function') {
      notify(`${label}: configured URL or hs.urlevent.openURL is unavailable`);
      return false;
    }
    try {
      const opened = !!hs.urlevent.openURL(url);
      if (!opened) notify(`${label}: URL action failed`);
      return opened;
    } catch (error) {
      notify(`${label}: ${String(error)}`);
      return false;
    }
  }

  function runHookmark(script, label) {
    if (!hs || !hs.osascript || typeof hs.osascript.applescript !== 'function' ||
        !hs.timer || typeof hs.timer.doAfter !== 'function') {
      notify(`${label}: documented AppleScript and timer APIs are unavailable`);
      return false;
    }
    try {
      const timer = hs.timer.doAfter(0.2, () => {
        Promise.resolve().then(() => hs.osascript.applescript(script)).then(result => {
          if (result && result.success) notify(`${label} completed`);
          else notify(`${label} failed${result && result.error ? `: ${result.error}` : ''}`);
        }).catch(error => notify(`${label} failed: ${String(error)}`));
      });
      if (!timer) {
        notify(`${label}: could not schedule the AppleScript`);
        return false;
      }
      return true;
    } catch (error) {
      notify(`${label} failed to schedule: ${String(error)}`);
      return false;
    }
  }

  const hookThisScript = [
    'tell application "Hookmark"',
    '  set theBookmark to bookmark from active window',
    '  set theAddress to address of theBookmark',
    'end tell',
    'set the clipboard to theAddress',
  ].join('\n');
  const hookToThisScript = [
    'set sourceAddress to the clipboard',
    'tell application "Hookmark"',
    '  set sourceBookmark to first bookmark whose address is sourceAddress',
    '  set targetBookmark to bookmark from active window',
    '  hook sourceBookmark and targetBookmark',
    'end tell',
  ].join('\n');

  // The cards, their order and their icons come from config/user.js (`actionsGrid`).
  // Simple cards run a script, a command or a URL; built-in cards are below.
  const cards = require('../modules/grid-cards.js');
  const icon = spec => cards.iconFor(GridCraft, spec);
  const submenu = (card, items) => GridCraft.Action.new({ description: card.name, key: card.key, submenu: items, icon: icon(card.icon) });

  const music = musicApp
    ? require('./music.js').createMusicActions({ GridCraft, musicApp })
    : null;
  const caffeinate = coffee
    ? require('../modules/coffee.js').createCaffeinateActions({
        GridCraft, coffee, usageTracker: require('../modules/usage-tracker.js'),
      })
    : null;
  const foldersPromise = require('./folders.js').createFolderActions({ GridCraft, gridConfig, hs });
  const jumpRows = jumpActions === undefined
    ? require('./jump.js').createJumpActions({ GridCraft, integrations })
    : jumpActions;
  if (!Array.isArray(jumpRows) || !jumpRows.every(row => Array.isArray(row) && row.every(isGridAction))) {
    throw new TypeError('jumpActions must be rows of GridCraft Action objects when provided');
  }

  const builtins = {
    hookmarkCopy: card => action(card.key, card.name, icon(card.icon),
      () => runHookmark(hookThisScript, 'Hookmark: copy link')),
    hookmarkHook: card => action(card.key, card.name, icon(card.icon),
      () => runHookmark(hookToThisScript, 'Hookmark: hook to copied link')),
    music: card => music ? submenu(card, music) : empty(card.key),
    caffeinate: card => caffeinate ? submenu(card, caffeinate) : empty(card.key),
    folders: () => null, // Filled in once the folder list (from zoxide) is ready.
    exportShortcuts: card => action(card.key, card.name, icon(card.icon), () => {
      try {
        const path = require('../modules/shortcuts-export.js').exportShortcutsHtml(hs, gridConfig.keybindings.grids);
        if (typeof console !== 'undefined' && console.log) console.log(`Shortcuts export opened: ${path}`);
        return path;
      } catch (error) {
        notify(`Shortcuts export failed: ${error.message || error}`);
        return false;
      }
    }),
    jumpTo: card => jumpRows.length ? submenu(card, jumpRows) : empty(card.key),
    lockScreen: card => action(card.key, card.name, icon(card.icon), () => {
      if (!hs || !hs.power || typeof hs.power.lockScreen !== 'function') {
        notify('hs.power.lockScreen is unavailable');
        return false;
      }
      return hs.power.lockScreen();
    }),
    vpnToggle: card => action(card.key, card.name, icon(card.icon), () => {
      try { return require('../modules/system.js').vpnToggle(); }
      catch (error) { notify(`VPN toggle failed: ${String(error)}`); return false; }
    }),
    // Super+K's key display (modules/key-display.js), started by init.js.
    keyDisplay: card => action(card.key, card.name, icon(card.icon), () => {
      const display = globalThis.keyDisplay;
      if (!display) { notify('Key display is not running; the console says why'); return false; }
      return display.toggle();
    }),
    reload: card => action(card.key, card.name, icon(card.icon), () => {
      if (!hs || !hs.timer || typeof hs.timer.doAfter !== 'function' || typeof hs.reload !== 'function') {
        notify('Hammerspoon 2 reload APIs are unavailable');
        return false;
      }
      try {
        const timer = hs.timer.doAfter(0.1, () => hs.reload());
        return !!timer;
      } catch (error) {
        notify(`Hammerspoon 2 reload failed: ${String(error)}`);
        return false;
      }
    }),
  };
  const kinds = {
    builtin: card => {
      if (!Object.prototype.hasOwnProperty.call(builtins, card.builtin)) {
        throw new TypeError(`Actions grid: unknown built-in '${card.builtin}' (known: ${Object.keys(builtins).join(', ')})`);
      }
      return builtins[card.builtin](card);
    },
    script: card => action(card.key, card.name, icon(card.icon), () => runConfiguredScript(card.script, card.name)),
    command: card => action(card.key, card.name, icon(card.icon),
      () => runTask(card.command[0], card.command.slice(1), card.name)),
    url: card => action(card.key, card.name, icon(card.icon), () => openMacro(card.url, card.name)),
  };

  let foldersSlot = null;
  for (const [rowIndex, row] of require('../config/index.js').actionsGrid.entries()) {
    rows.push(row.map((card, column) => {
      const kind = cards.kindOf(card, Object.keys(kinds), 'Actions grid');
      if (!kind) return empty(card.key);
      if (kind === 'builtin' && card.builtin === 'folders') foldersSlot = { rowIndex, column, card };
      return kinds[kind](card);
    }));
  }

  return foldersPromise.then(folders => {
    if (foldersSlot) rows[foldersSlot.rowIndex][foldersSlot.column] = submenu(foldersSlot.card, folders);
    const usageTracker = require('../modules/usage-tracker.js');
    usageTracker.instrumentRows('actions', rows);
    gridConfig.keybindings.registerGrid('hyper', 'a', 'Actions Grid', 'Music, folders, sites, scripts');
    return GridCraft.Grid.new(
      gridConfig.hotkeys.hyper,
      'a',
      rows,
      'Actions Grid',
      gridConfig.createGridConfig(GridCraft)
    );
  });
}

module.exports = { createActionsGrid };
