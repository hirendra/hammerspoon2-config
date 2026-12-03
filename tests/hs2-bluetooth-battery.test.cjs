'use strict';

// modules/bluetooth-battery.js: Super+B shows this Mac and the Bluetooth devices' batteries,
// remembers the last level of each, and alerts when a live device runs low.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  createBatteryMonitor, createBluetoothBattery, createLowBatteryAlerts,
  describe, describeMac, alertLevel, deviceKind, readDevices, parseAccessoryPower, ago,
} = require('../modules/bluetooth-battery.js');

const SUPER = ['ctrl', 'cmd', 'alt'];
const DIR = '/Users/someone/Library/Application Support/Hammerspoon 2/bluetooth-battery';
const HOUR = 3600 * 1000;

const PMSET = [
  "Now drawing from 'AC Power'",
  ' -InternalBattery-0 (id=31415926)\t80%; AC attached; not charging present: true',
  ' -Sam’s AirPods4 Case (id=27182818)\t88%; discharging present: true',
  ' -Sam’s AirPods4 (id=27182819)\t100%; charging; 0:00 remaining present: true',
  '',
].join('\n');

/** A peripheral that answers a battery read with `level`, recording its calls. */
function peripheral(level, calls = []) {
  return {
    connect: async () => { calls.push('connect'); },
    readBatteryLevel: async () => { calls.push('read'); return level; },
    disconnect: async () => { calls.push('disconnect'); },
  };
}

function makeHs({ devices = [], accps = '', files = {}, power, task = true } = {}) {
  const disk = { ...files };
  const bound = [];
  const timers = [];
  const hs = {
    bluetooth: { connectedDevices: () => hs._devices, on: () => {}, off: () => {} },
    ...(task && { task: { runAsync: async () => ({ stdout: hs._accps }) } }),
    ...(power && { power }),
    fs: {
      exists: p => p in disk || p === DIR,
      read: p => disk[p],
      write: (p, content) => { disk[p] = content; return true; },
      mkdir: () => true,
    },
    timer: {
      doAfter: (seconds, fn) => { const t = { seconds, fn, stopped: false, stop() { this.stopped = true; } }; timers.push(t); return t; },
      doEvery: (seconds, fn) => { const t = { seconds, fn, every: true, stopped: false, stop() { this.stopped = true; } }; timers.push(t); return t; },
    },
    hotkey: { bind: (mods, key, fn) => { const hotkey = { mods, key, fn, destroyed: false, destroy() { this.destroyed = true; } }; bound.push(hotkey); return hotkey; } },
  };
  hs._devices = devices;
  hs._accps = accps;
  return { hs, disk, bound, timers };
}

function monitorFor(options = {}) {
  const h = makeHs(options);
  const clock = { t: 1_000_000 * HOUR };
  const monitor = createBatteryMonitor({ hs: h.hs, dir: DIR, now: () => clock.t, bleTimeoutSeconds: 5 });
  return { ...h, clock, monitor };
}

const names = list => list.map(entry => entry.name);

// ── parsing and text ────────────────────────────────────────────────────────────

test('pmset output: the Mac is skipped and a Case line folds into its AirPods', () => {
  const entries = parseAccessoryPower(PMSET);
  assert.equal(entries.length, 1);
  assert.deepEqual(entries[0], { name: 'Sam’s AirPods4', batteryLevel: 100, batteryLevels: { case: 88 } });
  assert.deepEqual(parseAccessoryPower(' -Mouse (id=1)\t40%; discharging present: false'), [], 'a source that is not present is skipped');
  assert.deepEqual(parseAccessoryPower(''), []);
});

test('describe: earbuds list each part, others a single level, a main level beside a case level', () => {
  assert.equal(describe({ name: 'AirPods', batteryLevel: 89, batteryLevels: { left: 100, right: 100, case: 89 } }), 'AirPods  L 100%  R 100%  Case 89%');
  assert.equal(describe({ name: 'Buds', batteryLevel: 40, batteryLevels: { left: 40 } }), 'Buds  L 40%');
  assert.equal(describe({ name: 'Mouse', batteryLevel: 87.4 }), 'Mouse  87%');
  assert.equal(describe({ name: 'AirPods4', batteryLevel: 100, batteryLevels: { case: 88 } }), 'AirPods4  100%  Case 88%');
  assert.equal(describe({ name: 'Speaker', batteryLevel: null, batteryLevels: null }), 'Speaker  no battery info');
  assert.equal(describe({ name: null, address: 'aa-bb', batteryLevel: 5 }), 'aa-bb  5%');
});

test('alertLevel uses the device level, else the lower earbud, never the case', () => {
  assert.equal(alertLevel({ batteryLevel: 30, batteryLevels: { left: 10 } }), 30);
  assert.equal(alertLevel({ batteryLevel: null, batteryLevels: { left: 60, right: 15, case: 5 } }), 15);
  assert.equal(alertLevel({ batteryLevel: null, batteryLevels: { case: 5 } }), null);
  assert.equal(alertLevel({ batteryLevel: null, batteryLevels: null }), null);
});

test('describeMac: level and power state; no battery or no reading gives null', () => {
  const mac = info => ({ power: { batteryInfo: () => info } });
  assert.equal(describeMac(mac({ percentage: 81, isCharging: false, source: 'ac' })), 'This Mac  81%  plugged in');
  assert.equal(describeMac(mac({ percentage: 40, isCharging: true, source: 'ac' })), 'This Mac  40%  charging');
  assert.equal(describeMac(mac({ percentage: 12, isCharging: false, source: 'battery' })), 'This Mac  12%  on battery');
  assert.equal(describeMac(mac(null)), null);
  assert.equal(describeMac(mac({ percentage: -1, source: 'ac' })), null);
  assert.equal(describeMac({ power: { batteryInfo: () => { throw new Error('boom'); } } }), null);
});

test('ago: minutes, hours, then days', () => {
  assert.deepEqual([0, 5 * 60000, 3 * HOUR, 47 * HOUR, 72 * HOUR].map(ago), ['1m ago', '5m ago', '3h ago', '47h ago', '3d ago']);
});

test('readDevices: nothing connected, Bluetooth failing, and no hs.bluetooth each explain themselves', () => {
  assert.match(readDevices({ bluetooth: { connectedDevices: () => [] } }).message, /No Bluetooth devices connected/);
  assert.match(readDevices({ bluetooth: { connectedDevices: () => { throw new Error('permission denied'); } } }).message, /permission denied/);
  assert.match(readDevices({}).message, /not available/);
});

// ── the monitor ─────────────────────────────────────────────────────────────────

test('refresh merges Bluetooth devices with the accessory power sources', async () => {
  const h = monitorFor({ accps: PMSET, devices: [{ name: 'Magic Mouse', address: 'a', batteryLevel: 87 }] });
  const { live } = await h.monitor.refresh();
  assert.deepEqual(names(live).sort(), ['Magic Mouse', 'Sam’s AirPods4']);
  const pods = live.find(entry => entry.name === 'Sam’s AirPods4');
  assert.deepEqual([pods.batteryLevel, pods.batteryLevels], [100, { case: 88 }]);
});

test('the same accessory named by both sources appears once; earbuds named differently are matched by their case level', async () => {
  const same = monitorFor({ accps: ' -Magic Mouse (id=1)\t90%; discharging present: true',
    devices: [{ name: 'Magic Mouse', address: 'a', batteryLevel: null }] });
  const { live } = await same.monitor.refresh();
  assert.deepEqual(live.map(entry => [entry.name, entry.batteryLevel]), [['Magic Mouse', 90]], 'pmset fills a level Bluetooth lacked');

  const twin = monitorFor({ accps: PMSET, devices: [{ name: 'AirPods 4 (ANC)', address: 'p', batteryLevel: 100, batteryLevels: { left: 100, right: 100, case: 88 } }] });
  const merged = await twin.monitor.refresh();
  assert.deepEqual(names(merged.live), ['AirPods 4 (ANC)'], 'one row, not two');
  assert.deepEqual(merged.remembered, [], 'and no remembered copy under the pmset name');
});

test('a connected headset hs.bluetooth has no level for (Soundcore Liberty 5 Pro) gets it from pmset', async () => {
  const liberty = ' -soundcore Liberty 5 Pro (id=1123581321)\t100%; charged present: true';
  const h = monitorFor({ accps: liberty, devices: [{ name: 'soundcore Liberty 5 Pro', address: 'l', batteryLevel: null, batteryLevels: null, lowEnergyPeripheral: async () => null }] });
  const { live } = await h.monitor.refresh();
  assert.deepEqual(live.map(entry => [entry.name, entry.batteryLevel]), [['soundcore Liberty 5 Pro', 100]]);
});

test('accessory power sources go stale after two minutes and the device is then only remembered', async () => {
  const h = monitorFor({ accps: PMSET });
  await h.monitor.refresh();
  assert.equal(h.monitor.snapshot().live.length, 1);
  h.clock.t += 3 * 60000;
  const later = h.monitor.snapshot();
  assert.deepEqual([later.live.length, names(later.remembered)], [0, ['Sam’s AirPods4']]);
});

test('levels are remembered on disk with the time, and a new monitor reads them back', async () => {
  const h = monitorFor({ devices: [{ name: 'Trackpad', address: 't', batteryLevel: 98 }] });
  await h.monitor.refresh();
  assert.ok(h.disk[`${DIR}/last-seen.json`], 'last-seen.json written');
  h.hs._devices = [];
  h.clock.t += 5 * HOUR;
  const reborn = createBatteryMonitor({ hs: h.hs, dir: DIR, now: () => h.clock.t }).load();
  const { live, remembered } = reborn.snapshot();
  assert.equal(live.length, 0);
  assert.deepEqual(remembered.map(entry => [entry.name, entry.batteryLevel, h.clock.t - entry.at]), [['Trackpad', 98, 5 * HOUR]]);
});

test('a remembered level older than 30 days is dropped; an unreadable file starts empty', async () => {
  const h = monitorFor({ devices: [{ name: 'Mouse', address: 'm', batteryLevel: 50 }] });
  await h.monitor.refresh();
  h.hs._devices = [];
  h.clock.t += 31 * 24 * HOUR;
  assert.deepEqual(h.monitor.snapshot().remembered, []);
  const broken = monitorFor({ files: { [`${DIR}/last-seen.json`]: '{not json' } });
  const quiet = console.error; console.error = () => {};
  try { broken.monitor.load(); } finally { console.error = quiet; }
  assert.deepEqual(broken.monitor.snapshot().remembered, []);
});

test('a device macOS has no level for is read over BLE, then disconnected', async () => {
  const calls = [];
  const h = monitorFor({ devices: [{ name: 'ZX81', address: 'p', batteryLevel: null, batteryLevels: null, lowEnergyPeripheral: async () => peripheral(58, calls) }] });
  const { live } = await h.monitor.refresh();
  assert.deepEqual(calls, ['connect', 'read', 'disconnect']);
  assert.deepEqual(live.map(entry => [entry.name, entry.batteryLevel]), [['ZX81', 58]]);
  assert.equal(h.monitor.snapshot().live[0].batteryLevel, 58, 'kept between refreshes');
});

test('BLE is not tried for a device macOS already has a level for', async () => {
  const calls = [];
  const h = monitorFor({ devices: [{ name: 'Mouse', address: 'm', batteryLevel: 70, lowEnergyPeripheral: async () => { calls.push('asked'); return null; } }] });
  await h.monitor.refresh();
  assert.deepEqual(calls, []);
});

test('a device with no BLE battery is left alone for 30 minutes, then tried again', async () => {
  const asked = [];
  const device = { name: 'Liberty', address: 'l', batteryLevel: null, batteryLevels: null, lowEnergyPeripheral: async () => { asked.push(1); return null; } };
  const h = monitorFor({ devices: [device] });
  const { live } = await h.monitor.refresh();
  assert.equal(describe(live[0]), 'Liberty  no battery info');
  await h.monitor.refresh();
  assert.equal(asked.length, 1, 'not asked again straight away');
  h.clock.t += 31 * 60000;
  await h.monitor.refresh();
  assert.equal(asked.length, 2);
});

test('a BLE read that never answers times out and still disconnects', async () => {
  const calls = [];
  const stuck = { connect: () => new Promise(() => {}), readBatteryLevel: async () => 1, disconnect: async () => { calls.push('disconnect'); } };
  const h = monitorFor({ devices: [{ name: 'ZX81', address: 'p', batteryLevel: null, lowEnergyPeripheral: async () => stuck }] });
  const pending = h.monitor.refresh();
  await new Promise(resolve => setImmediate(resolve));
  h.timers.filter(t => !t.every && t.seconds === 5).forEach(t => t.fn());
  const { live } = await pending;
  assert.deepEqual(calls, ['disconnect']);
  assert.equal(live[0].batteryLevel, null);
});

test('pmset is run through iconv, because its MacRoman output would otherwise be dropped by hs.task', async () => {
  const h = monitorFor({ accps: PMSET });
  const ran = [];
  h.hs.task.runAsync = async (command, args) => { ran.push([command, ...args]); return { stdout: PMSET }; };
  await h.monitor.refresh();
  assert.deepEqual(ran, [['/bin/sh', '-c', '/usr/bin/pmset -g accps | /usr/bin/iconv -f MACROMAN -t UTF-8']]);
});

test('a failing pmset or a missing hs.task leaves the Bluetooth levels intact; overlapping refreshes share one run', async () => {
  const noTask = monitorFor({ task: false, devices: [{ name: 'Mouse', address: 'm', batteryLevel: 70 }] });
  assert.deepEqual((await noTask.monitor.refresh()).live.map(e => e.batteryLevel), [70]);
  const failing = monitorFor({ devices: [{ name: 'Mouse', address: 'm', batteryLevel: 70 }] });
  failing.hs.task.runAsync = async () => { throw new Error('pmset exploded'); };
  const quiet = console.warn; console.warn = () => {};
  try { assert.deepEqual((await failing.monitor.refresh()).live.map(e => e.batteryLevel), [70]); } finally { console.warn = quiet; }
  let runs = 0;
  const shared = monitorFor({ devices: [] });
  shared.hs.task.runAsync = async () => { runs++; return { stdout: '' }; };
  await Promise.all([shared.monitor.refresh(), shared.monitor.refresh()]);
  assert.equal(runs, 1);
});

// ── the grid ────────────────────────────────────────────────────────────────────

function gridHarness(options = {}) {
  const h = monitorFor(options);
  const grids = [];
  const GridCraft = {
    Action: { new: spec => ({ ...spec }) },
    Icon: { phosphor: (name, weight) => ({ phosphor: name, weight }), fromImage: image => ({ kind: 'image', image }) },
    Grid: { new: (mods, key, rows, title, config) => {
      const grid = { mods, key, rows, title, config, started: false, destroyed: false, modal: { isActive: true },
        start() { this.started = true; return this; }, destroy() { this.destroyed = true; this.modal.isActive = false; } };
      grids.push(grid);
      return grid;
    } },
  };
  const checked = [];
  const drawn = [];
  const controller = createBluetoothBattery({
    hs: h.hs, GridCraft, gridConfig: { createGridConfig: () => ({}) }, mods: SUPER, key: 'b', chord: 'Super+B',
    checkChord: (...args) => checked.push(args), monitor: h.monitor, now: () => h.clock.t,
    renderIcon: options => { drawn.push(options); return options.rendered === false ? null : { gauge: options }; },
    ...(options.controller || {}),
  });
  return { ...h, grids, controller, checked, drawn };
}

const text = grid => grid.rows.flat().map(card => card.description);
const settle = () => new Promise(resolve => setImmediate(resolve));

test('creating it is inert; start() checks the chord, loads the memory and binds Super+B', () => {
  const h = gridHarness();
  assert.equal(h.bound.length, 0);
  h.controller.start();
  assert.deepEqual(h.checked, [[SUPER, 'b', 'Super+B']]);
  assert.deepEqual([h.bound[0].mods, h.bound[0].key], [SUPER, 'b']);
  assert.equal(h.controller.getState().active, true);
  h.controller.start();
  assert.equal(h.bound.length, 1, 'a second start() binds nothing more');
});

test('a taken chord throws from start() and binds nothing', () => {
  const h = gridHarness();
  const taken = createBluetoothBattery({ hs: h.hs, GridCraft: { Grid: {}, Action: {} }, gridConfig: { createGridConfig() {} },
    mods: SUPER, key: 'b', checkChord: () => { throw new Error('Super+B is already registered'); }, monitor: h.monitor });
  assert.throws(() => taken.start(), /already registered/);
  assert.equal(h.bound.length, 0);
});

const brief = cards => cards.map(card => [card.name, card.kind, card.level, card.dim, card.subtitle]);

test('cards: this Mac first, live devices sorted, then remembered ones dimmed with their age', async () => {
  const power = { batteryInfo: () => ({ percentage: 81, isCharging: false, source: 'ac' }) };
  const h = gridHarness({ power, devices: [{ name: 'Trackpad', address: 't', batteryLevel: 98 }, { name: 'Keyboard', address: 'k', batteryLevel: 100 }] });
  await h.monitor.refresh();
  h.hs._devices = [{ name: 'Keyboard', address: 'k', batteryLevel: 100 }];
  h.clock.t += 5 * HOUR;
  assert.deepEqual(brief(h.controller.cards(h.monitor.snapshot())), [
    ['This Mac', 'mac', 81, false, 'plugged in'],
    ['Keyboard', 'keyboard', 100, false, ''],
    ['Trackpad', 'trackpad', 98, true, 'last seen 5h ago'],
  ]);
});

test('earbuds get a second card for the case; differing buds are spelled out; a missing level says so', () => {
  const h = gridHarness({ devices: [
    { name: 'AirPods 4', address: 'p', batteryLevel: 90, batteryLevels: { left: 90, right: 100, case: 88 } },
    { name: 'Speaker', address: 's', batteryLevel: null, batteryLevels: null, lowEnergyPeripheral: async () => null },
  ] });
  assert.deepEqual(brief(h.controller.cards(h.monitor.snapshot())), [
    ['AirPods 4', 'earbuds', 90, false, 'L 90% · R 100%'],
    ['AirPods 4 Case', 'case', 88, false, ''],
    ['Speaker', 'device', null, false, 'no battery info'],
  ]);
  const same = gridHarness({ devices: [{ name: 'Buds', address: 'b', batteryLevel: 70, batteryLevels: { left: 70, right: 70 } }] });
  assert.equal(same.controller.cards(same.monitor.snapshot())[0].subtitle, '', 'equal buds need no note');
});

test('the card text is the name and its note on two lines; each card draws a gauge icon, cached per look', async () => {
  const h = gridHarness({ devices: [{ name: 'Mouse', address: 'm', batteryLevel: 38 }, { name: 'Mouse 2', address: 'n', batteryLevel: 38 }] });
  const grid = h.controller.show();
  const cardsDrawn = grid.rows.flat();
  assert.deepEqual(cardsDrawn.map(card => card.description), ['Mouse', 'Mouse 2']);
  assert.deepEqual(cardsDrawn.map(card => card.icon.kind), ['image', 'image']);
  assert.equal(h.drawn.length, 1, 'two mice at 38% share one drawn gauge');
  assert.deepEqual([h.drawn[0].kind, h.drawn[0].level, h.drawn[0].dim, h.drawn[0].low], ['mouse', 38, false, 20]);
  h.hs._devices = [{ name: 'Mouse', address: 'm', batteryLevel: 12 }];
  assert.equal(h.controller.rows()[0][0].description, 'Mouse');
  assert.ok(h.drawn.some(options => options.level === 12 && !options.dim), 'a new level draws a new gauge');
  assert.ok(h.drawn.some(options => options.level === 38 && options.dim), 'and the other mouse is now drawn dim, as remembered');
  await settle();
});

test('the grid asks for big icons; the ring turns red at the alert threshold', () => {
  const h = gridHarness({ devices: [{ name: 'Mouse', address: 'm', batteryLevel: 38 }], controller: { lowPercent: 40, iconSize: 120 } });
  const grid = h.controller.show();
  assert.equal(grid.config.iconSize, 120);
  assert.equal(gridHarness({ devices: [{ name: 'Mouse', address: 'm', batteryLevel: 38 }] }).controller.show().config.iconSize, 200, 'big by default');
  assert.equal(h.drawn[0].low, 40);
  const off = gridHarness({ devices: [{ name: 'Mouse', address: 'm', batteryLevel: 38 }], controller: { lowPercent: 0 } });
  off.controller.show();
  assert.equal(off.drawn[0].low, 20, 'alerts off still colours red at 20');
});

test('without a drawn gauge the level is spelled out in the text', () => {
  const noRender = gridHarness({ devices: [{ name: 'Mouse', address: 'm', batteryLevel: 38 }], controller: { renderIcon: () => null } });
  const card = noRender.controller.rows()[0][0];
  assert.equal(card.description, 'Mouse  38%');
  assert.deepEqual(card.icon, { phosphor: 'info', weight: 'bold' });
  const throwing = gridHarness({ devices: [{ name: 'Mouse', address: 'm', batteryLevel: 38 }], controller: { renderIcon: () => { throw new Error('no canvas'); } } });
  const quiet = console.warn; console.warn = () => {};
  try { assert.equal(throwing.controller.rows()[0][0].description, 'Mouse  38%'); } finally { console.warn = quiet; }
});

test('deviceKind: overrides first, then the name, the Bluetooth class, a BLE-only device, else generic', () => {
  const kind = (name, extra = {}, overrides) => deviceKind({ name, ...extra }, overrides);
  assert.equal(kind('ZX81', {}, { zx81: 'phone' }), 'phone', 'override, any case');
  assert.equal(kind('Sam’s AirPods4'), 'earbuds');
  assert.equal(kind('AirPods Max'), 'headphones');
  assert.equal(kind('soundcore Liberty 5 Pro'), 'earbuds');
  assert.equal(kind('Hiren Hindocha’s Trackpad #1'), 'trackpad');
  assert.equal(kind('HH Magic Mouse'), 'mouse');
  assert.equal(kind('Logitech K760'), 'keyboard');
  assert.equal(kind('Sam’s Apple Watch'), 'watch');
  assert.equal(kind('Sam’s iPad'), 'tablet');
  assert.equal(kind('Unnamed', { majorClass: 4 }), 'headphones');
  assert.equal(kind('Unnamed', { majorClass: 5, minorClass: 0x40 }), 'keyboard');
  assert.equal(kind('Unnamed', { majorClass: 5, minorClass: 0x80 }), 'mouse');
  assert.equal(kind('ZX81', { viaBle: true }), 'phone');
  assert.equal(kind('Thing'), 'device');
});

test('a phone read over BLE gets the phone glyph, and an override from settings wins', async () => {
  const device = { name: 'ZX81', address: 'p', batteryLevel: null, batteryLevels: null, lowEnergyPeripheral: async () => peripheral(52) };
  const h = gridHarness({ devices: [device] });
  await h.monitor.refresh();
  assert.equal(h.controller.cards(h.monitor.snapshot())[0].kind, 'phone');
  const tagged = monitorFor({ devices: [{ name: 'Gizmo', address: 'g', batteryLevel: 80 }] });
  const monitor = createBatteryMonitor({ hs: tagged.hs, dir: DIR, now: () => tagged.clock.t, kinds: { Gizmo: 'watch' } });
  assert.equal(monitor.snapshot().live[0].kind, 'watch');
});

test('nothing connected and nothing remembered gives one explanatory card with no gauge', () => {
  const none = gridHarness({ devices: [] });
  assert.deepEqual(none.controller.rows().flat().map(card => card.description), ['No Bluetooth devices connected']);
  assert.equal(none.drawn.length, 0);
  const failing = gridHarness();
  failing.hs.bluetooth.connectedDevices = () => { throw new Error('permission denied'); };
  assert.deepEqual(failing.controller.rows().flat().map(card => card.description), ['Bluetooth unavailable: permission denied']);
});

test('the key opens the grid at once from what is known, then redraws it when the refresh finds more', async () => {
  const h = gridHarness({ devices: [{ name: 'Mouse', address: 'm', batteryLevel: 50 }] });
  h.hs._accps = PMSET;
  h.controller.start();
  h.bound[0].fn();
  assert.deepEqual(text(h.grids[0]), ['Mouse'], 'drawn before any refresh finished, so without the AirPods');
  await settle();
  await settle();
  assert.equal(h.grids.length, 2, 'redrawn once, with the AirPods the refresh found');
  assert.equal(h.grids[0].destroyed, true);
  assert.deepEqual(text(h.grids[1]).sort(), ['Mouse', 'Sam’s AirPods4', 'Sam’s AirPods4 Case']);
  assert.equal(h.grids[1].title, 'Bluetooth battery');
});

test('a refresh that changes nothing does not redraw; a grid closed meanwhile is left closed', async () => {
  const same = gridHarness({ devices: [{ name: 'Mouse', address: 'm', batteryLevel: 50 }] });
  same.controller.start();
  same.bound[0].fn();
  await settle(); await settle();
  assert.equal(same.grids.length, 1);

  const closed = gridHarness({ devices: [{ name: 'Mouse', address: 'm', batteryLevel: 50 }] });
  closed.hs._accps = PMSET;
  closed.controller.start();
  closed.bound[0].fn();
  closed.grids[0].modal.isActive = false;
  await settle(); await settle();
  assert.equal(closed.grids.length, 1, 'not reopened behind the user\'s back');
});

test('stop() releases the chord and closes the grid', () => {
  const h = gridHarness({ devices: [{ name: 'Mouse', address: 'm', batteryLevel: 50 }] });
  h.controller.start();
  h.bound[0].fn();
  h.controller.stop();
  assert.equal(h.bound[0].destroyed, true);
  assert.equal(h.grids[0].destroyed, true);
});

// ── the alerts ──────────────────────────────────────────────────────────────────

function alertHarness({ devices = [], accps = '', lowPercent = 20, checkMinutes = 15 } = {}) {
  const h = monitorFor({ devices, accps });
  const sent = [];
  const listeners = [];
  h.hs.bluetooth.on = (event, fn) => listeners.push([event, fn]);
  h.hs.bluetooth.off = (event, fn) => listeners.splice(listeners.findIndex(l => l[1] === fn), 1);
  const alerts = createLowBatteryAlerts({ hs: h.hs, lowPercent, checkMinutes, notify: message => sent.push(message), monitor: h.monitor });
  return { ...h, alerts, sent, listeners };
}

test('a device at or under the threshold alerts once, and again only after it was seen above it', async () => {
  const h = alertHarness({ devices: [{ address: 'a', name: 'Mouse', batteryLevel: 20 }, { address: 'b', name: 'Trackpad', batteryLevel: 21 }] });
  await h.alerts.check();
  assert.deepEqual(h.sent, ['Mouse battery is at 20%'], 'exactly 20 alerts; 21 does not');
  await h.alerts.check();
  assert.equal(h.sent.length, 1, 'still low: no repeat');
  h.hs._devices[0].batteryLevel = 90;
  await h.alerts.check();
  h.hs._devices[0].batteryLevel = 15;
  await h.alerts.check();
  assert.deepEqual(h.sent, ['Mouse battery is at 20%', 'Mouse battery is at 15%']);
});

test('earbuds alert on the lower bud; no reading never alerts; the phone alerts through its BLE level', async () => {
  const h = alertHarness({ devices: [
    { address: 'a', name: 'AirPods', batteryLevel: null, batteryLevels: { left: 80, right: 12, case: 3 } },
    { address: 'b', name: 'Speaker', batteryLevel: null, batteryLevels: null, lowEnergyPeripheral: async () => null },
    { address: 'c', name: 'ZX81', batteryLevel: null, batteryLevels: null, lowEnergyPeripheral: async () => peripheral(15) },
  ] });
  await h.alerts.check();
  assert.deepEqual(h.sent.sort(), ['AirPods battery is at 12%', 'ZX81 battery is at 15%']);
});

test('AirPods that only pmset knows about alert too', async () => {
  const h = alertHarness({ accps: ' -Sam’s AirPods4 (id=1)\t12%; discharging present: true' });
  await h.alerts.check();
  assert.deepEqual(h.sent, ['Sam’s AirPods4 battery is at 12%']);
});

test('a remembered device never alerts', async () => {
  const h = alertHarness({ devices: [{ address: 'a', name: 'Mouse', batteryLevel: 5 }] });
  await h.monitor.refresh();
  h.hs._devices = [];
  await h.alerts.check();
  assert.deepEqual(h.sent, []);
});

test('start() watches connects and polls every checkMinutes; a connect checks after a short wait; stop() releases both', async () => {
  const h = alertHarness({ checkMinutes: 10 });
  h.alerts.start();
  assert.equal(h.listeners[0][0], 'connected');
  const poll = h.timers.find(t => t.every);
  assert.equal(poll.seconds, 600);
  h.hs._devices.push({ address: 'a', name: 'Mouse', batteryLevel: 5 });
  h.listeners[0][1]();
  const settleTimer = h.timers.find(t => !t.every && t.seconds === 5);
  assert.ok(settleTimer, 'waits 5 seconds after a connect');
  assert.deepEqual(h.sent, []);
  settleTimer.fn();
  await settle(); await settle();
  assert.deepEqual(h.sent, ['Mouse battery is at 5%']);
  h.alerts.start();
  assert.equal(h.listeners.length, 1, 'a second start() adds nothing');
  h.alerts.stop();
  assert.equal(poll.stopped, true);
  assert.equal(h.listeners.length, 0);
});

test('lowPercent 0 turns the alerts off, bad settings throw, and a failing check never escapes the timer', async () => {
  const off = alertHarness({ lowPercent: 0, devices: [{ address: 'a', name: 'Mouse', batteryLevel: 1 }] });
  off.alerts.start();
  assert.deepEqual([off.listeners.length, off.timers.length, off.sent.length], [0, 0, 0]);
  assert.throws(() => createLowBatteryAlerts({ hs: {}, lowPercent: 150 }), /lowPercent/);
  assert.throws(() => createLowBatteryAlerts({ hs: {}, checkMinutes: 0 }), /checkMinutes/);
  const h = alertHarness({ devices: [{ address: 'a', name: 'Mouse', batteryLevel: 50 }] });
  h.alerts.start();
  h.hs._devices.push({ address: 'b', name: 'Bad', get batteryLevel() { throw new Error('boom'); } });
  const warned = [];
  const quiet = console.warn; console.warn = message => warned.push(message);
  try {
    assert.doesNotThrow(() => h.timers.find(t => t.every).fn());
    await settle(); await settle();
  } finally { console.warn = quiet; }
  assert.ok(warned.some(message => /low-battery check failed/.test(message)));
});

// ── wiring ──────────────────────────────────────────────────────────────────────

test('init.js starts the grid and the alerts from the bluetoothBattery settings; the Help grid and docs list Super+B', () => {
  const root = path.join(__dirname, '..');
  const init = fs.readFileSync(path.join(root, 'init.js'), 'utf8');
  assert.match(init, /startController\("Bluetooth battery", "Super\+B"/);
  assert.match(init, /mods: SUPER, key: "b", chord: "Super\+B"/);
  assert.match(init, /startController\("Bluetooth low-battery alerts"/);
  assert.match(init, /createBatteryMonitor\(\{\s+hs, dir: settings\.dir, kinds: Object\.fromEntries\(settings\.icons \|\| \[\]\),/);
  assert.match(init, /monitor: globalThis\.bluetoothBatteryMonitor, lowPercent: settings\.lowPercent/);
  assert.match(fs.readFileSync(path.join(root, 'grids/apps-launchers.js'), 'utf8'), /Super\+B Battery levels/);
  assert.match(fs.readFileSync(path.join(root, 'docs/HOTKEYS.md'), 'utf8'), /\| Super\+B \|/);
  for (const file of ['../config/user.example.js', './fixtures/user.js']) {
    const settings = require(file)({ home: '/Users/x' }).bluetoothBattery;
    assert.deepEqual(Object.keys(settings).sort(), ['checkMinutes', 'dir', 'icons', 'lowPercent']);
    assert.ok(Array.isArray(settings.icons) && settings.icons.every(pair => pair.length === 2), 'icons are [name, kind] pairs');
    assert.equal(settings.lowPercent, 20);
    assert.ok(settings.dir.startsWith('/Users/x/'), 'the memory lives outside the repository');
  }
});
