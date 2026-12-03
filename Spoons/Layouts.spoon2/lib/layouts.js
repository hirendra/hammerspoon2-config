'use strict';

// Saved-layout grid for Hammerspoon 2. Importing this module is inert: storage is
// read only on explicit grid construction, and the root trigger is created there.
// Saved layouts live in ~/.hammerspoon2/layouts.json, read and written.
const LAYOUT_SUFFIX = '/.hammerspoon2/layouts.json';
const LAYOUT_KEYS = '1234567890qwertyuiopdfghjkzxcvbnm';
// The v1 key string accidentally includes `d`, already assigned to Delete Layout.
// Keep the source string literal, but reserve both fixed action keys in v2.
const RESERVED_ACTION_KEYS = new Set(['s', 'd']);
const AVAILABLE_LAYOUT_KEYS = Array.from(LAYOUT_KEYS).filter(key => !RESERVED_ACTION_KEYS.has(key));
const HIDE_ALL_SCRIPT = `tell application "Finder"
    set visible of every process whose visible is true and name is not "Finder" to false
    set the collapsed of windows to true
end tell`;

function getPaths(hs) {
  const home = hs.fs.homeDirectory();
  if (typeof home !== 'string' || !home) throw new Error('Could not resolve the Hammerspoon 2 home directory');
  const prefix = home.endsWith('/') ? home.slice(0, -1) : home;
  return { file: `${prefix}${LAYOUT_SUFFIX}` };
}

function readLayouts(hs, paths) {
  if (!hs.fs.exists(paths.file)) return Object.create(null);
  const raw = hs.fs.read(paths.file, 0, 0);
  if (raw == null || raw === '') return Object.create(null);
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? Object.assign(Object.create(null), parsed)
      : Object.create(null);
  } catch (error) {
    console.warn(`[Layouts] Could not parse ${path}: ${String(error)}`);
    return Object.create(null);
  }
}

function notify(hs, message) {
  if (hs.notify && typeof hs.notify.show === 'function') hs.notify.show('Layouts', message);
  else console.warn(`[Layouts] ${message}`);
}

function frameRecord(frame) {
  if (!frame || ![frame.x, frame.y, frame.w, frame.h].every(Number.isFinite)) return null;
  return { x: frame.x, y: frame.y, w: frame.w, h: frame.h };
}

function assertUniqueActionKeys(rows) {
  const seen = new Set();
  for (const row of rows) {
    for (const action of row) {
      const key = String(action.key).toLowerCase();
      if (seen.has(key)) throw new Error(`Duplicate Layouts action key: ${key}`);
      seen.add(key);
    }
  }
}

function waitForApp(hs, title, timeoutMs = 10000) {
  return new Promise(resolve => {
    const deadline = Date.now() + timeoutMs;
    const poll = () => {
      const app = hs.application.matchingName(title);
      if (app && Array.isArray(app.allWindows) && app.allWindows.length > 0) {
        resolve(app);
        return;
      }
      if (Date.now() >= deadline) {
        resolve(app || null);
        return;
      }
      hs.timer.doAfter(0.25, poll);
    };
    poll();
  });
}

function moveWindowToScreen(win, targetScreen, HSRect) {
  const sourceScreen = win && win.screen;
  if (!sourceScreen || !targetScreen || !sourceScreen.frame || !targetScreen.frame) return false;
  if (sourceScreen.uuid === targetScreen.uuid) return true;

  const frame = frameRecord(win.frame);
  const sourceFrame = frameRecord(sourceScreen.frame);
  const destinationFrame = frameRecord(targetScreen.frame);
  if (!frame || !sourceFrame || !destinationFrame) return false;

  const unitFrame = new HSRect(frame.x, frame.y, frame.w, frame.h).toUnitRect(sourceScreen.frame);
  if (!unitFrame || typeof unitFrame.fromUnitRect !== 'function') return false;
  return !!win.moveAndResize(unitFrame.fromUnitRect(targetScreen.frame));
}

function createLayoutsGrid({ hs, GridCraft, gridConfig, HSRect }) {
  if (!hs || !hs.fs || typeof hs.fs.homeDirectory !== 'function' ||
      typeof hs.fs.read !== 'function' || typeof hs.fs.write !== 'function' ||
      typeof hs.fs.exists !== 'function' || typeof hs.fs.mkdir !== 'function') {
    throw new TypeError('Documented Hammerspoon 2 filesystem APIs are required');
  }
  if (!GridCraft || !GridCraft.Grid || typeof GridCraft.Grid.new !== 'function' ||
      !GridCraft.Action || typeof GridCraft.Action.new !== 'function' ||
      !GridCraft.Icon || typeof GridCraft.Icon.phosphor !== 'function') {
    throw new TypeError('GridCraft Grid, Action, and Icon APIs are required');
  }
  if (!gridConfig || !gridConfig.hotkeys || !gridConfig.hotkeys.hyper ||
      typeof gridConfig.createGridConfig !== 'function') {
    throw new TypeError('gridConfig.hotkeys.hyper and createGridConfig are required');
  }
  const rectProbe = typeof HSRect === 'function' ? new HSRect(0, 0, 1, 1) : null;
  if (!rectProbe || typeof rectProbe.toUnitRect !== 'function' || typeof rectProbe.fromUnitRect !== 'function' ||
      !hs.screen || typeof hs.screen.all !== 'function' || !hs.window || typeof hs.window.visibleWindows !== 'function' ||
      !hs.application || typeof hs.application.matchingName !== 'function' ||
      !hs.task || typeof hs.task.runAsync !== 'function' ||
      !hs.timer || typeof hs.timer.doAfter !== 'function' ||
      !hs.ui || typeof hs.ui.textPrompt !== 'function' || typeof hs.ui.dialog !== 'function' ||
      !hs.chooser || typeof hs.chooser.create !== 'function' ||
      !hs.osascript || typeof hs.osascript.applescript !== 'function') {
    throw new Error('Required documented Hammerspoon 2 Layouts APIs are unavailable');
  }

  const paths = getPaths(hs);
  let layouts = readLayouts(hs, paths);
  const action = (key, description, handler, icon) => GridCraft.Action.new({ key, description, handler, icon });

  function persist() {
    const directory = paths.file.slice(0, paths.file.lastIndexOf('/'));
    if (!hs.fs.exists(directory) && !hs.fs.mkdir(directory)) throw new Error('Could not create the layouts directory');
    if (!hs.fs.write(paths.file, JSON.stringify(layouts, null, 2))) throw new Error('Could not write the layouts file');
  }

  function saveCurrentLayout(name) {
    const screens = {};
    const windows = hs.window.visibleWindows();
    for (const screen of hs.screen.all()) {
      const monitor = screens[screen.uuid] = { 'Monitor Name': screen.name, apps: {} };
      for (const win of windows) {
        if (!win || !win.application || !win.screen || win.screen.uuid !== screen.uuid) continue;
        const title = win.application.title;
        if (!title || title === 'Hammerspoon' || title === 'Hammerspoon 2') continue;
        const frame = frameRecord(win.frame);
        if (!frame) continue;
        (monitor.apps[title] || (monitor.apps[title] = [])).push(frame);
      }
    }
    layouts[name] = screens;
    persist();
    notify(hs, `Layout '${name}' saved`);
  }

  function showSavePrompt() {
    hs.ui.textPrompt('Enter Layout Name')
      .informativeText('Please enter layout name')
      .defaultText('Eg- Home Office')
      .buttons(['OK', 'Cancel'])
      .onButton((buttonIndex, text) => {
        const name = typeof text === 'string' ? text.trim() : '';
        if (buttonIndex !== 0 || !name) return;
        try { saveCurrentLayout(name); }
        catch (error) { notify(hs, `Could not save layout: ${String(error)}`); }
      })
      .show();
  }

  function restoreAppWindows(title, frames, screen) {
    if (!Array.isArray(frames) || !frames.length) return Promise.resolve();
    return hs.task.runAsync('/usr/bin/open', ['-a', title], {}, null).then(result => {
      if (!result || result.exitCode !== 0) {
        notify(hs, `Could not launch '${title}' (${result ? result.exitCode : 'no result'})`);
        return false;
      }
      return waitForApp(hs, title);
    }, error => {
      notify(hs, `Could not launch '${title}': ${String(error)}`);
      return false;
    }).then(app => {
      if (app === false) return;
      if (!app) {
        notify(hs, `Could not find a window for '${title}'`);
        return;
      }
      app.activate();
      const windows = app.allWindows;
      for (let index = 0; index < Math.min(windows.length, frames.length); index += 1) {
        const record = frameRecord(frames[index]);
        if (!record || !(record.w < screen.fullFrame.w && record.h < screen.fullFrame.h)) continue;
        const win = windows[index];
        if (!win || typeof win.moveAndResize !== 'function') {
          notify(hs, `Could not restore window ${index + 1} for '${title}'`);
          continue;
        }
        if (!moveWindowToScreen(win, screen, HSRect)) {
          notify(hs, `Could not move window ${index + 1} for '${title}' to its saved monitor`);
          continue;
        }
        if (!win.moveAndResize(new HSRect(record.x, record.y, record.w, record.h))) {
          notify(hs, `Could not restore window ${index + 1} for '${title}'`);
        }
      }
    }).catch(error => {
      notify(hs, `Could not restore '${title}': ${String(error)}`);
    });
  }

  function restoreLayout(name) {
    if (!Object.prototype.hasOwnProperty.call(layouts, name)) {
      notify(hs, `No layout named '${name}' found`);
      return Promise.resolve();
    }
    const layout = layouts[name];
    if (!layout || typeof layout !== 'object') return Promise.resolve();
    let chain = Promise.resolve();
    for (const [uuid, monitor] of Object.entries(layout)) {
      const screen = hs.screen.all().find(candidate => candidate.uuid === uuid);
      if (!screen || !monitor || typeof monitor !== 'object') continue;
      for (const [title, frames] of Object.entries(monitor.apps || {})) {
        chain = chain.then(() => restoreAppWindows(title, frames, screen));
      }
    }
    return chain.catch(error => notify(hs, `Layout restore failed: ${String(error)}`));
  }

  function hideThenRestore(name) {
    hs.osascript.applescript(HIDE_ALL_SCRIPT).then(result => {
      if (!result || !result.success) throw new Error(result && result.raw ? result.raw : 'hideAll AppleScript failed');
      return new Promise(resolve => hs.timer.doAfter(0.5, resolve));
    }).then(() => restoreLayout(name)).catch(error => notify(hs, `Could not prepare layout restore: ${String(error)}`));
  }

  function showDeleteChooser() {
    layouts = readLayouts(hs, paths);
    const names = Object.keys(layouts).sort();
    if (!names.length) { notify(hs, 'No layouts to delete'); return; }
    const chooser = hs.chooser.create();
    chooser.setChoices(names.map(text => ({ text, subText: 'Delete this layout' })));
    chooser.onSelect = choice => {
      if (!choice) return;
      hs.ui.dialog('Delete Layout')
        .informativeText(`Are you sure you want to delete '${choice.text}'?`)
        .buttons(['Delete', 'Cancel'])
        .onButton(buttonIndex => {
          if (buttonIndex !== 0) return;
          try {
            delete layouts[choice.text];
            persist();
            notify(hs, `Layout '${choice.text}' deleted`);
          } catch (error) { notify(hs, `Could not delete layout: ${String(error)}`); }
        })
        .show();
    };
    chooser.show();
  }

  const rows = [[
    action('s', 'Save Current Layout', () => hs.timer.doAfter(0.2, showSavePrompt), GridCraft.Icon.phosphor('floppy-disk-bold', 'bold')),
    action('d', 'Delete Layout', () => hs.timer.doAfter(0.2, showDeleteChooser), GridCraft.Icon.phosphor('trash-bold', 'bold')),
  ]];
  const names = Object.keys(layouts).sort();
  if (names.length > AVAILABLE_LAYOUT_KEYS.length) {
    notify(hs, `Only ${AVAILABLE_LAYOUT_KEYS.length} of ${names.length} saved layouts have shortcut keys`);
  }
  if (!names.length) {
    rows.push([action('1', 'No layouts saved', () => notify(hs, "Use 'S' to save current layout"), GridCraft.Icon.phosphor('info-bold', 'bold'))]);
  } else {
    let row = [];
    names.slice(0, AVAILABLE_LAYOUT_KEYS.length).forEach((name, index) => {
      row.push(action(AVAILABLE_LAYOUT_KEYS[index], name, () => hideThenRestore(name), GridCraft.Icon.phosphor('layout-bold', 'bold')));
      if (row.length === 5) { rows.push(row); row = []; }
    });
    if (row.length) rows.push(row);
  }

  assertUniqueActionKeys(rows);
  gridConfig.keybindings.registerGrid('hyper', '8', 'Window Layouts', 'Save and restore window arrangements');
  const grid = GridCraft.Grid.new(gridConfig.hotkeys.hyper, '8', rows, 'Layouts', gridConfig.createGridConfig(GridCraft));
  Object.defineProperty(grid, 'restoreLayout', { value: hideThenRestore, enumerable: false });
  return grid;
}

function bindLayoutsURL(hs, layoutsGrid) {
  if (!hs || !hs.urlevent || typeof hs.urlevent.bind !== 'function') throw new TypeError('URL event API unavailable');
  if (!layoutsGrid || typeof layoutsGrid.restoreLayout !== 'function') throw new TypeError('A created Layouts grid is required');
  hs.urlevent.bind('layouts', (_event, params) => {
    const name = params && params.layout;
    if (typeof name === 'string' && name) return layoutsGrid.restoreLayout(name);
    return undefined;
  });
}

module.exports = { createLayoutsGrid, bindLayoutsURL };
