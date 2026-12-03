'use strict';

// Grid actions that hand off to an app show that app's icon, resolved by bundle ID
// so the icon survives the app moving (several apps here live in /Applications/Setapp).

const test = require('node:test');
const assert = require('node:assert/strict');

const bundleIcon = id => ({ kind: 'bundle', id, isBundleID: true });
const iconAPI = {
  phosphor: name => ({ kind: 'phosphor', name }),
  fromMacIcon: path => ({ kind: 'app', path }),
  forApplication: (id, isBundleID) => ({ kind: 'bundle', id, isBundleID }),
};

test('System Toggles: Talon and VPN show the Talon and FortiClient icons', () => {
  globalThis.hs = {
    appinfo: { environment: { HOME: '/mock-home' } },
    audiodevice: { defaultOutputDevice() {}, defaultInputDevice() {} },
    osascript: { applescript() {} },
    urlevent: { openURL() {} },
    eventtap: { keyStrokesAsync() {} },
    application: { matchingBundleID: () => null },
  };
  for (const m of ['../grids/toggle.js', '../modules/system.js', '../modules/location.js', '../modules/vpn.js', '../modules/firewall.js', '../modules/grid-config.js', '../modules/usage-tracker.js']) {
    delete require.cache[require.resolve(m)];
  }
  let rows = null;
  const GridCraft = {
    Action: { new: spec => ({ ...spec }) },
    Icon: iconAPI,
    Grid: { new(mods, key, r) { rows = r; return {}; } },
  };
  const gridConfig = {
    hotkeys: { hyper: [] },
    keyboardMaestro: { dnd_toggle: 'x' },
    keybindings: { registerGrid() {} },
    createGridConfig: () => ({}),
  };
  require('../grids/toggle.js').createToggleGrid({ GridCraft, gridConfig, hs: globalThis.hs });
  const byKey = Object.fromEntries(rows.flat().filter(a => a && a.key).map(a => [a.key, a.icon]));
  assert.deepEqual(byKey.t, bundleIcon('com.talonvoice.Talon'));
  assert.deepEqual(byKey.c, bundleIcon('com.fortinet.FortiClient'));
  assert.equal(byKey.k.kind, 'phosphor', 'system-only toggles keep their glyphs');
  delete globalThis.hs;
});

test('Hyper+X: Console shows the Hammerspoon 2 icon', () => {
  let rows = null;
  const GridCraft = {
    Action: { new: spec => ({ ...spec }) },
    Icon: iconAPI,
    Configuration: { new: () => ({ replace(o) { Object.assign(this, o); return this; } }) },
    Grid: { new(mods, key, r) { rows = r; return {}; } },
  };
  require('../grids/apps-launchers.js').createExtraApps(GridCraft, null, { openConsole() {} });
  const consoleAction = rows.flat().find(a => a.key === '/');
  assert.equal(consoleAction.description, 'Console');
  assert.deepEqual(consoleAction.icon, bundleIcon('net.tenshu.Hammerspoon-2'));
});

test('Super+A: hand-off actions in Safari, Chrome and MailMate show the target app', () => {
  const appActions = require('../modules/app-actions.js');
  const expected = {
    Safari: { c: 'com.google.Chrome', d: 'com.devon-technologies.think', i: 'com.marcoarment.instapaperpro', o: 'md.obsidian',
      p: 'kristofa.pinboard.in-bookmarker', s: 'com.readdle.PDFExpert-Mac', t: 'com.culturedcode.ThingsMac' },
    'Google Chrome': { o: 'md.obsidian', s: 'com.apple.Safari' },
    MailMate: { d: 'com.devon-technologies.think', t: 'com.culturedcode.ThingsMac', r: 'de.holtwick.mac.receipts-setapp' },
  };
  for (const [appName, icons] of Object.entries(expected)) {
    let grid = null;
    const GridCraft = {
      Action: { new: spec => spec },
      Icon: iconAPI,
      Grid: { new(mods, key, rows, title) { grid = { rows, title, start() { return this; }, destroy() {} }; return grid; } },
    };
    const hs = {
      application: { frontmost: () => ({ name: appName, bundlePath: `/Applications/${appName}.app` }) },
      eventtap: { keyStroke() {} },
      timer: { doAfter: () => ({}) },
    };
    appActions.create({ hs, GridCraft, gridConfig: { hotkeys: { super: [] }, createGridConfig: () => ({}) } }).show();
    const byKey = Object.fromEntries(grid.rows.flat().map(a => [a.key, a.icon]));
    for (const [key, bundleID] of Object.entries(icons)) {
      assert.deepEqual(byKey[key], bundleIcon(bundleID), `${appName} ${key}`);
    }
    const ownKey = Object.keys(byKey).find(k => !(k in icons));
    if (ownKey) assert.deepEqual(byKey[ownKey], { kind: 'app', path: `/Applications/${appName}.app` }, `${appName} ${ownKey} keeps the app's own icon`);
  }
});

test('Hyper+A: app actions show the app they run (BTT under Setapp, reload as Hammerspoon 2)', async () => {
  const previousHs = globalThis.hs;
  globalThis.hs = {
    appinfo: { environment: { HOME: '/mock-home' } },
    fs: { homeDirectory: () => '/mock-home', attributes: () => ({ type: 'directory' }), mkdir: () => true, append: () => true },
    task: { runAsync: () => Promise.resolve({ exitCode: 0, stdout: '', stderr: '' }) },
  };
  let rows = null;
  const GridCraft = {
    Action: { new: spec => ({ ...spec, classes: spec.empty ? ['empty'] : [] }) },
    Icon: { ...iconAPI, fileContents: path => ({ kind: 'file', path }) },
    Configuration: { new: () => ({ replace(o) { Object.assign(this, o); return this; } }) },
    Grid: { new(mods, key, r) { rows = r; return {}; } },
  };
  try {
    const gridConfig = require('../modules/grid-config.js');
    require('../grids/folders.js').clearCache();
    await require('../grids/actions.js').createActionsGrid({ GridCraft, gridConfig, jumpActions: [] });
    const byKey = Object.fromEntries(rows.flat().filter(a => a && a.key).map(a => [a.key, a.icon]));
    assert.deepEqual(byKey.x, { kind: 'app', path: '/Applications/Hammerspoon 2.app' });
    assert.deepEqual(byKey.t, { kind: 'app', path: '/Applications/Setapp/BetterTouchTool.app' });
    assert.deepEqual(byKey.s, { kind: 'app', path: '/Applications/Setapp/CleanShot X.app' });
    assert.deepEqual(byKey.v, { kind: 'app', path: '/Applications/FortiClient.app' });
  } finally {
    globalThis.hs = previousHs;
  }
});
