const test = require('node:test');
const assert = require('node:assert/strict');

test('System Toggles grid factory binds Hyper+0 without invoking any toggle action', () => {
  const calls = [];
  globalThis.hs = {
    appinfo: { environment: { HOME: '/mock-home' } },
    audiodevice: {
      defaultOutputDevice() { throw new Error('toggle action must not run during construction'); },
      defaultInputDevice() { throw new Error('toggle action must not run during construction'); },
    },
    osascript: { applescript() { throw new Error('AppleScript must not run during construction'); } },
    urlevent: { openURL() { throw new Error('URL action must not run during construction'); } },
    eventtap: { keyStrokesAsync() { throw new Error('keystrokes must not run during construction'); } },
    application: { matchingBundleID() { return null; } },
  };
  delete require.cache[require.resolve('../grids/toggle.js')];
  for (const m of ['system', 'location', 'vpn', 'firewall']) delete require.cache[require.resolve(`../modules/${m}.js`)];
  delete require.cache[require.resolve('../modules/grid-config.js')];
  delete require.cache[require.resolve('../modules/usage-tracker.js')];

  const GridCraft = {
    Action: { new: spec => ({ ...spec, classes: spec.empty ? ['empty'] : [] }) },
    Icon: { phosphor: name => ({ name }), forApplication: id => ({ id }) },
    Grid: { new(...args) { calls.push(args); return { args }; } },
  };
  const registrations = [];
  const gridConfig = {
    hotkeys: { hyper: ['cmd', 'shift', 'ctrl', 'alt'] },
    keyboardMaestro: { dnd_toggle: 'kmtrigger://dnd' },
    keybindings: { registerGrid(...args) { registrations.push(args); } },
    createGridConfig: () => ({ test: true }),
  };

  const { createToggleGrid } = require('../grids/toggle.js');
  const grid = createToggleGrid({ GridCraft, gridConfig, hs: globalThis.hs });

  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0][0], ['cmd', 'shift', 'ctrl', 'alt']);
  assert.equal(calls[0][1], '0');
  assert.equal(calls[0][3], 'System Toggles');
  assert.equal(grid.args, calls[0]);
  assert.deepEqual(registrations, [['hyper', '0', 'System Toggles', 'Audio, VPN, display, accessibility']]);
  assert.equal(calls[0][2].flat().filter(action => action && typeof action.handler === 'function').length, 10);
  delete globalThis.hs;
});

test('Hyper+0 n clears notifications natively, with no Keyboard Maestro macro', async () => {
  const opened = [];
  const presses = [];
  const banner = {
    subrole: 'AXNotificationCenterBanner',
    actionNames: () => ['Name:Close\nTarget:0x0\nSelector:(null)'],
    performAction: name => { presses.push(name); banner.gone = true; return true; },
  };
  const root = { children: () => (banner.gone ? [] : [banner]) };
  const hs = {
    appinfo: { environment: { HOME: '/mock-home' } },
    audiodevice: { defaultOutputDevice() {}, defaultInputDevice() {} },
    osascript: { applescript() {} },
    urlevent: { openURL: url => { opened.push(url); return true; } },
    eventtap: { keyStrokesAsync() {} },
    hotkey: { bind() { return {}; } },
    timer: { doAfter: (seconds, fn) => fn() },
    ax: { applicationElement: () => root },
    application: {
      matchingBundleID() { return null; },
      runningApplications: () => [{ bundleID: 'com.apple.notificationcenterui' }],
    },
  };
  globalThis.hs = hs;
  delete require.cache[require.resolve('../grids/toggle.js')];
  const GridCraft = {
    Action: { new: spec => ({ ...spec, classes: [] }) },
    Icon: { phosphor: name => ({ name }), forApplication: id => ({ id }) },
    Grid: { new(...args) { return { args }; } },
  };
  const gridConfig = {
    hotkeys: { hyper: [] }, keyboardMaestro: { dnd_toggle: 'kmtrigger://dnd' },
    keybindings: { registerGrid() {} }, createGridConfig: () => ({}),
  };
  const { createToggleGrid } = require('../grids/toggle.js');
  const grid = createToggleGrid({ GridCraft, gridConfig, hs });
  const card = grid.args[2].flat().find(action => action && action.key === 'n');
  assert.equal(card.description, 'Clear Notifications');
  assert.equal(await card.handler(), true);
  assert.deepEqual(presses, ['Name:Close\nTarget:0x0\nSelector:(null)']);
  assert.deepEqual(opened, [], 'no kmtrigger URL');
  delete globalThis.hs;
});

test('Hyper+0 t runs talon_toggle.sh and plays Pop, with no Keyboard Maestro macro', async () => {
  const runs = [];
  const opened = [];
  const played = [];
  const hs = {
    appinfo: { environment: { HOME: '/mock-home' } },
    audiodevice: { defaultOutputDevice() {}, defaultInputDevice() {} },
    osascript: { applescript() {} },
    urlevent: { openURL: url => { opened.push(url); return true; } },
    eventtap: { keyStrokesAsync() {} },
    task: { runAsync: (exe, args) => { runs.push([exe, ...args]); return Promise.resolve({ exitCode: 0, stdout: '', stderr: '' }); } },
    sound: { named: name => ({ play: () => played.push(name) }) },
    application: { matchingBundleID() { return null; } },
  };
  globalThis.hs = hs;
  delete require.cache[require.resolve('../grids/toggle.js')];
  const GridCraft = {
    Action: { new: spec => ({ ...spec, classes: [] }) },
    Icon: { phosphor: name => ({ name }), forApplication: id => ({ id }) },
    Grid: { new(...args) { return { args }; } },
  };
  const gridConfig = {
    hotkeys: { hyper: [] }, keyboardMaestro: { dnd_toggle: 'kmtrigger://dnd' },
    paths: { talon_toggle: '/mock/scripts/talon_toggle.sh' },
    keybindings: { registerGrid() {} }, createGridConfig: () => ({}),
  };
  const { createToggleGrid } = require('../grids/toggle.js');
  const grid = createToggleGrid({ GridCraft, gridConfig, hs });
  const card = grid.args[2].flat().find(action => action && action.key === 't');
  assert.equal(await card.handler(), true);
  assert.deepEqual(runs, [['/mock/scripts/talon_toggle.sh']]);
  assert.deepEqual(played, ['Pop']);
  assert.deepEqual(opened, [], 'no kmtrigger URL');
  delete globalThis.hs;
});
