'use strict';

// Battery levels for this Mac and the Bluetooth devices around it, in three parts.
//
// createBatteryMonitor reads and remembers the levels. Its sources:
//   - hs.bluetooth connected devices (macOS's own figure: Magic keyboard, mouse,
//     trackpad, AirPods it has heard from);
//   - `pmset -g accps`, the accessory power sources macOS keeps: AirPods and their
//     case, and the same Magic accessories. AirPods in their case are listed here
//     although Bluetooth reports them as not connected;
//   - the standard BLE Battery Service, for a connected device macOS has no figure for
//     (an iPhone). That needs a brief GATT connection, so it is tried only for such
//     devices, with a timeout, and a device that has no such service is left alone for
//     30 minutes.
//   Every level seen is remembered in `dir`/last-seen.json with the time, so a device
//   that is not connected now still shows its last level and how long ago it was seen.
//
// createBluetoothBattery is Super+B: a GridCraft grid with this Mac first, then the live
// devices, then the remembered ones. Each card is a ring gauge (modules/battery-icons.js)
// with the device's glyph and level, its name below, and a line under that for what is
// worth saying ("L 90% · R 100%", "last seen 5h ago", "no battery info"). Earbuds get a
// second card for their case. It opens at once from what is known, then refreshes in the
// background and redraws if anything changed.
//
// createLowBatteryAlerts notifies once when a live device is at or under `lowPercent`,
// checked when a device connects and every `checkMinutes`. A device alerts again only
// after it has been seen above the threshold. Earbuds go by the lower bud, the case is
// ignored, remembered devices never alert, and the Mac's own battery is left to macOS.
//
// GridCraft and the chord check are injected. Importing is inert; start() binds the
// chord (and, for the alerts, starts watching).

const { notifier } = require('./notify.js');

const COLUMNS = 4;
const PARTS = [['left', 'L'], ['right', 'R'], ['case', 'Case']];
const BUDS = ['left', 'right'];
const CONNECT_SETTLE_SECONDS = 5;
const ACCPS_TTL_MS = 2 * 60 * 1000;
const BLE_TTL_MS = 60 * 60 * 1000;
const BLE_RETRY_MS = 30 * 60 * 1000;
// pmset writes names in MacRoman (an apostrophe in "Sam’s AirPods" is the byte 0xD5), which is
// not valid UTF-8, and hs.task silently drops output it cannot decode. So the text is
// converted to UTF-8 inside the command.
const PMSET_COMMAND = '/usr/bin/pmset -g accps | /usr/bin/iconv -f MACROMAN -t UTF-8';

const percent = value => `${Math.round(value)}%`;
const isLevel = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const deviceName = device => (typeof device.name === 'string' && device.name.trim()) || String(device.address || 'Unknown device');
/** One key per device whichever source named it: lower case, letters and digits only. */
const normalize = name => String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');

const KIND_PATTERNS = [
  ['headphones', /airpods max|headphone|headset|beats studio/i],
  ['earbuds', /airpods|earbuds|buds|liberty|earphone|pods/i],
  ['trackpad', /trackpad/i],
  ['mouse', /mouse/i],
  ['keyboard', /keyboard|\bk\d{3}\b/i],
  ['watch', /watch/i],
  ['tablet', /ipad/i],
  ['phone', /iphone|phone/i],
];

/**
 * What kind of device this is, for its glyph: a name in `overrides` (exact, any case),
 * then the name, then the Bluetooth device class, then a BLE-only device that has a
 * Battery Service (in practice a phone), else a generic device.
 */
function overrideFor(name, overrides) {
  const wanted = Object.entries(overrides || {}).find(([key]) => key.toLowerCase() === String(name || '').toLowerCase());
  return wanted ? String(wanted[1]) : null;
}

function deviceKind(entry, overrides = {}) {
  const name = String(entry.name || '');
  const overridden = overrideFor(name, overrides);
  if (overridden) return overridden;
  const byName = KIND_PATTERNS.find(([, pattern]) => pattern.test(name));
  if (byName) return byName[0];
  if (entry.majorClass === 4) return 'headphones';
  if (entry.majorClass === 5) {
    if (entry.minorClass & 0x40) return 'keyboard';
    if (entry.minorClass & 0x80) return 'mouse';
  }
  return entry.viaBle ? 'phone' : 'device';
}

/** "5m ago", "3h ago", "2d ago". */
function ago(ms) {
  const minutes = Math.max(0, Math.round(ms / 60000));
  if (minutes < 60) return `${Math.max(1, minutes)}m ago`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours}h ago` : `${Math.round(hours / 24)}d ago`;
}

/** The text for one device: its name, then its battery level(s). */
function describe(device) {
  const name = deviceName(device);
  const levels = device.batteryLevels && typeof device.batteryLevels === 'object' ? device.batteryLevels : {};
  const parts = PARTS.filter(([part]) => isLevel(levels[part])).map(([part, short]) => `${short} ${percent(levels[part])}`);
  const hasBuds = BUDS.some(part => isLevel(levels[part]));
  if (!hasBuds && isLevel(device.batteryLevel)) parts.unshift(percent(device.batteryLevel));
  return parts.length ? `${name}  ${parts.join('  ')}` : `${name}  no battery info`;
}

/** The level a low-battery alert goes by: the device's own, or the lower earbud. null when unknown. */
function alertLevel(device) {
  if (isLevel(device.batteryLevel)) return device.batteryLevel;
  const buds = device.batteryLevels && typeof device.batteryLevels === 'object'
    ? BUDS.map(part => device.batteryLevels[part]).filter(isLevel)
    : [];
  return buds.length ? Math.min(...buds) : null;
}

/** This Mac's `{ level, state }` ("plugged in", "charging", "on battery"), or null with no battery or no reading. */
function macInfo(hs) {
  let info = null;
  try {
    info = hs.power && typeof hs.power.batteryInfo === 'function' ? hs.power.batteryInfo() : null;
  } catch (error) {
    console.warn(`[Bluetooth battery] could not read this Mac's battery: ${String(error)}`);
  }
  if (!info || !isLevel(info.percentage)) return null;
  return { level: info.percentage, state: info.isCharging ? 'charging' : info.source === 'ac' ? 'plugged in' : 'on battery' };
}

/** "This Mac  81%  plugged in", or null for a Mac with no battery or no reading. */
function describeMac(hs) {
  const mac = macInfo(hs);
  return mac ? `This Mac  ${percent(mac.level)}  ${mac.state}` : null;
}

/**
 * Reads the connected devices. Returns `{ devices }`, or `{ message }` when there is
 * nothing to list or Bluetooth cannot be read.
 */
function readDevices(hs) {
  if (!hs.bluetooth || typeof hs.bluetooth.connectedDevices !== 'function') {
    return { message: 'hs.bluetooth is not available in this Hammerspoon 2' };
  }
  let devices;
  try {
    devices = hs.bluetooth.connectedDevices() || [];
  } catch (error) {
    return { message: `Bluetooth unavailable: ${String(error && error.message || error)}` };
  }
  if (!devices.length) return { message: 'No Bluetooth devices connected' };
  return { devices };
}

/**
 * Parses `pmset -g accps` into `{ name, batteryLevel, batteryLevels }`, leaving out the
 * Mac's own battery. A "<name> Case" line is folded into "<name>" as its case level.
 */
function parseAccessoryPower(output) {
  const found = [];
  for (const line of String(output || '').split('\n')) {
    const match = /^\s*-(.+?) \(id=\d+\)\s+(\d+)%;/.exec(line);
    if (!match || /^InternalBattery/.test(match[1]) || !/present: true/.test(line)) continue;
    found.push({ name: match[1].trim(), batteryLevel: Number(match[2]), batteryLevels: null });
  }
  const result = [];
  for (const entry of found) {
    const base = /^(.*\S)\s+Case$/i.exec(entry.name);
    const owner = base && found.find(other => other !== entry && normalize(other.name) === normalize(base[1]));
    if (owner) owner.batteryLevels = { ...(owner.batteryLevels || {}), case: entry.batteryLevel };
    else result.push(entry);
  }
  return result;
}

/** Rejects if `promise` has not settled within `seconds`. */
function withTimeout(hs, promise, seconds, what) {
  return new Promise((resolve, reject) => {
    const timer = hs.timer.doAfter(seconds, () => reject(new Error(`${what} timed out`)));
    Promise.resolve(promise).then(
      value => { if (timer && timer.stop) timer.stop(); resolve(value); },
      error => { if (timer && timer.stop) timer.stop(); reject(error); });
  });
}

function createBatteryMonitor({
  hs = globalThis.hs, dir = null, now = () => Date.now(), bleTimeoutSeconds = 5, maxAgeDays = 30, kinds = {},
} = {}) {
  const folder = typeof dir === 'string' && dir ? dir.replace(/\/+$/, '') : null;
  const file = folder ? `${folder}/last-seen.json` : null;
  let seen = {};
  let accessories = { at: -Infinity, entries: [] };
  const ble = {};
  const bleSkipUntil = {};
  let running = null;

  function load() {
    seen = {};
    if (!file || !hs.fs || !hs.fs.exists(file)) return api;
    try {
      const saved = JSON.parse(hs.fs.read(file, 0, 0) || '{}');
      for (const [id, entry] of Object.entries(saved && typeof saved === 'object' ? saved : {})) {
        if (entry && typeof entry.name === 'string' && Number.isFinite(entry.at) && hasLevel(entry)) seen[id] = entry;
      }
    } catch (error) {
      console.error(`[Bluetooth battery] ${file} is unreadable, starting empty: ${String(error)}`);
    }
    return api;
  }

  function save() {
    if (!file) return;
    if (!hs.fs.mkdir(folder) && !hs.fs.exists(folder)) { console.warn(`[Bluetooth battery] could not create ${folder}`); return; }
    if (!hs.fs.write(file, JSON.stringify(seen, null, 1))) console.warn(`[Bluetooth battery] could not write ${file}`);
  }

  /** Whether a `{ batteryLevel, batteryLevels }` has any level in it. */
  const hasLevel = device => isLevel(device.batteryLevel)
    || (!!device.batteryLevels && typeof device.batteryLevels === 'object' && Object.values(device.batteryLevels).some(isLevel));

  const levelsOf = device => (device.batteryLevels && typeof device.batteryLevels === 'object' ? { ...device.batteryLevels } : null);

  /**
   * What is known right now, without waiting for anything: `live` devices (connected,
   * or an accessory power source seen in the last two minutes) and `remembered` ones
   * (last level seen, with `at`). Levels seen are remembered as a side effect.
   */
  function snapshot() {
    const t = now();
    const live = new Map();
    const covered = new Set();
    const { devices, message } = readDevices(hs);
    for (const device of devices || []) {
      const id = normalize(deviceName(device));
      const cached = ble[String(device.address)];
      const fromBle = !isLevel(device.batteryLevel) && !!cached && t - cached.at <= BLE_TTL_MS;
      live.set(id, {
        id, name: deviceName(device),
        batteryLevel: isLevel(device.batteryLevel) ? device.batteryLevel : (fromBle ? cached.level : null),
        batteryLevels: levelsOf(device),
        address: device.address, majorClass: device.majorClass, minorClass: device.minorClass, viaBle: fromBle,
      });
    }
    if (t - accessories.at <= ACCPS_TTL_MS) {
      for (const entry of accessories.entries) {
        const id = normalize(entry.name);
        const known = live.get(id);
        if (known) {
          if (!isLevel(known.batteryLevel)) known.batteryLevel = entry.batteryLevel;
          if (!known.batteryLevels && entry.batteryLevels) known.batteryLevels = { ...entry.batteryLevels };
          continue;
        }
        // The same earbuds can be named differently by Bluetooth and by pmset; their case level gives them away.
        const twin = entry.batteryLevels && isLevel(entry.batteryLevels.case)
          && [...live.values()].some(other => other.batteryLevels && other.batteryLevels.case === entry.batteryLevels.case);
        if (twin) covered.add(id);
        else live.set(id, { id, name: entry.name, batteryLevel: entry.batteryLevel, batteryLevels: entry.batteryLevels ? { ...entry.batteryLevels } : null });
      }
    }
    for (const entry of live.values()) {
      entry.kind = deviceKind(entry, kinds);
      if (hasLevel(entry)) seen[entry.id] = { name: entry.name, kind: entry.kind, batteryLevel: entry.batteryLevel, batteryLevels: entry.batteryLevels, at: t };
    }
    const horizon = maxAgeDays * 24 * 60 * 60 * 1000;
    const remembered = Object.entries(seen)
      .filter(([id, entry]) => !live.has(id) && !covered.has(id) && t - entry.at <= horizon)
      .map(([id, entry]) => ({ id, ...entry, kind: overrideFor(entry.name, kinds) || entry.kind || deviceKind(entry, kinds) }))
      .sort((a, b) => a.name.localeCompare(b.name));
    return { live: [...live.values()], remembered, message: devices ? null : message, at: t };
  }

  async function readAccessories() {
    if (!hs.task || typeof hs.task.runAsync !== 'function') return;
    try {
      const result = await hs.task.runAsync('/bin/sh', ['-c', PMSET_COMMAND]);
      accessories = { at: now(), entries: parseAccessoryPower(result && result.stdout) };
    } catch (error) {
      console.warn(`[Bluetooth battery] pmset -g accps failed: ${String(error && error.message || error)}`);
    }
  }

  /** The BLE Battery Service level of `device`, or null when it has none. */
  async function readBle(device) {
    const peripheral = await withTimeout(hs, device.lowEnergyPeripheral(), bleTimeoutSeconds, 'finding the BLE peripheral');
    if (!peripheral) return null;
    try {
      await withTimeout(hs, peripheral.connect(), bleTimeoutSeconds, 'connecting');
      const level = await withTimeout(hs, peripheral.readBatteryLevel(), bleTimeoutSeconds, 'reading the battery');
      return isLevel(level) ? level : null;
    } finally {
      try { await peripheral.disconnect(); } catch (_) { /* it may never have connected */ }
    }
  }

  async function readBatteryServices() {
    const { devices } = readDevices(hs);
    const t = now();
    const wanted = (devices || []).filter(device => alertLevel({ batteryLevel: device.batteryLevel, batteryLevels: levelsOf(device) }) === null
      && !(bleSkipUntil[String(device.address)] > t));
    await Promise.all(wanted.map(async device => {
      const address = String(device.address);
      try {
        const level = await readBle(device);
        if (level === null) bleSkipUntil[address] = now() + BLE_RETRY_MS;
        else { ble[address] = { level, at: now() }; delete bleSkipUntil[address]; }
      } catch (error) {
        bleSkipUntil[address] = now() + BLE_RETRY_MS;
      }
    }));
  }

  /** Reads every source again; resolves to a fresh snapshot. One refresh runs at a time. */
  function refresh() {
    if (running) return running;
    running = (async () => {
      try {
        await Promise.all([readAccessories(), readBatteryServices()]);
        const result = snapshot();
        save();
        return result;
      } finally {
        running = null;
      }
    })();
    return running;
  }

  const api = { load, snapshot, refresh, getState: () => ({ remembered: Object.keys(seen).length }) };
  return api;
}

function createBluetoothBattery({
  hs = globalThis.hs, GridCraft, gridConfig, mods, key, chord = 'Bluetooth battery chord', checkChord = () => {},
  monitor = createBatteryMonitor({ hs }), now = () => Date.now(), lowPercent = 20, iconSize = 200,
  renderIcon = options => require('./battery-icons.js').renderGauge({ hs, ...options }),
}) {
  if (!GridCraft || !GridCraft.Grid || !GridCraft.Action) throw new TypeError('Bluetooth battery needs GridCraft');
  if (!gridConfig || typeof gridConfig.createGridConfig !== 'function') throw new TypeError('Bluetooth battery needs gridConfig.createGridConfig');
  if (!hs || !hs.hotkey || typeof hs.hotkey.bind !== 'function') throw new TypeError('Bluetooth battery needs hs.hotkey.bind');

  let hotkey = null;
  let grid = null;
  const gauges = new Map();

  const isOpen = candidate => !!candidate && !candidate.destroyed && (candidate.modal ? candidate.modal.isActive !== false : true);
  const low = lowPercent > 0 ? lowPercent : 20;

  /** The gauge image for a kind, level and dimness; drawn once, then reused. */
  function gauge(kind, level, dim) {
    const cacheKey = `${kind}|${level === null ? '-' : Math.round(level)}|${dim ? 'dim' : 'live'}|${low}`;
    if (!gauges.has(cacheKey)) {
      let image = null;
      try { image = renderIcon({ kind, level, dim, low }); } catch (error) { console.warn(`[Bluetooth battery] could not draw a gauge: ${String(error)}`); }
      gauges.set(cacheKey, image || null);
    }
    return gauges.get(cacheKey);
  }

  /** The cards for a snapshot: `{ name, subtitle, kind, level, dim }`, this Mac first, then live, then remembered. */
  function cards(snapshot) {
    const result = [];
    const mac = macInfo(hs);
    if (mac) result.push({ name: 'This Mac', subtitle: mac.state, kind: 'mac', level: mac.level, dim: false });
    const ago_ = entry => `last seen ${ago(now() - entry.at)}`;
    const add = (entry, dim) => {
      const levels = entry.batteryLevels && typeof entry.batteryLevels === 'object' ? entry.batteryLevels : {};
      const buds = BUDS.map(part => levels[part]).filter(isLevel);
      const main = isLevel(entry.batteryLevel) ? entry.batteryLevel : (buds.length ? Math.min(...buds) : null);
      const notes = [];
      if (BUDS.every(part => isLevel(levels[part])) && levels.left !== levels.right) notes.push(`L ${percent(levels.left)} · R ${percent(levels.right)}`);
      if (main === null && !isLevel(levels.case)) notes.push('no battery info');
      if (dim) notes.push(ago_(entry));
      if (main !== null || !isLevel(levels.case)) result.push({ name: deviceName(entry), subtitle: notes.join(' · '), kind: entry.kind || 'device', level: main, dim });
      if (isLevel(levels.case)) result.push({ name: `${deviceName(entry)} Case`, subtitle: dim ? ago_(entry) : '', kind: 'case', level: levels.case, dim });
    };
    const byName = (a, b) => deviceName(a).localeCompare(deviceName(b));
    if (snapshot.live.length) [...snapshot.live].sort(byName).forEach(entry => add(entry, false));
    else if (!snapshot.remembered.length) result.push({ name: snapshot.message || 'No Bluetooth devices connected', subtitle: '', kind: 'none', level: null, dim: false });
    else if (snapshot.message && snapshot.message !== 'No Bluetooth devices connected') result.push({ name: snapshot.message, subtitle: '', kind: 'none', level: null, dim: false });
    snapshot.remembered.forEach(entry => add(entry, true));
    return result;
  }

  /** The text of a card; the level is only spelled out when no gauge could be drawn to show it. */
  function describeCard(card, image) {
    const level = !image && card.level !== null ? `  ${percent(card.level)}` : '';
    return `${card.name}${level}${card.subtitle ? `\n${card.subtitle}` : ''}`;
  }

  function rows(snapshot = monitor.snapshot()) {
    const actions = cards(snapshot).map(card => {
      const image = card.kind === 'none' ? null : gauge(card.kind, card.level, card.dim);
      const icon = image && typeof GridCraft.Icon.fromImage === 'function' ? GridCraft.Icon.fromImage(image) : GridCraft.Icon.phosphor('info', 'bold');
      return GridCraft.Action.new({ description: describeCard(card, image && GridCraft.Icon.fromImage ? image : null), icon });
    });
    const result = [];
    for (let i = 0; i < actions.length; i += COLUMNS) result.push(actions.slice(i, i + COLUMNS));
    return result;
  }

  const signature = snapshot => JSON.stringify(cards(snapshot));

  function open(snapshot) {
    if (grid && !grid.destroyed) grid.destroy();
    const config = gridConfig.createGridConfig(GridCraft);
    config.iconSize = iconSize;
    grid = GridCraft.Grid.new([], null, rows(snapshot), 'Bluetooth battery', config);
    grid.start();
    return grid;
  }

  /**
   * Opens the grid at once from what is known, then refreshes in the background and
   * redraws it if the refresh changed anything and the grid is still open.
   */
  function show() {
    const first = monitor.snapshot();
    const shown = signature(first);
    const current = open(first);
    monitor.refresh().then(next => {
      if (current !== grid || !isOpen(current) || signature(next) === shown) return;
      open(next);
    }).catch(error => console.warn(`[Bluetooth battery] refresh failed: ${String(error)}`));
    return current;
  }

  function start() {
    if (hotkey) return api;
    checkChord(mods, key, chord);
    monitor.load();
    hotkey = hs.hotkey.bind(mods, key, show);
    if (!hotkey) throw new Error(`could not bind ${chord}`);
    return api;
  }

  function stop() {
    if (hotkey) hotkey.destroy();
    hotkey = null;
    if (grid && !grid.destroyed) grid.destroy();
    grid = null;
    return api;
  }

  const api = { start, stop, show, rows, cards, getState: () => ({ active: !!hotkey }) };
  return api;
}

/**
 * Notifies once when a live device is at or under `lowPercent`.
 * `lowPercent: 0` turns the alerts off (start() watches nothing).
 */
function createLowBatteryAlerts({
  hs = globalThis.hs, lowPercent = 20, checkMinutes = 15, notify = notifier(hs, 'Bluetooth battery'),
  monitor = createBatteryMonitor({ hs }),
} = {}) {
  if (!Number.isFinite(lowPercent) || lowPercent < 0 || lowPercent > 100) throw new RangeError('lowPercent must be 0 to 100');
  if (!Number.isFinite(checkMinutes) || checkMinutes <= 0) throw new RangeError('checkMinutes must be above 0');

  const alerted = new Set();
  let timer = null;
  let onConnected = null;

  /** Reads every source once and alerts on the live devices newly at or under the threshold. */
  async function check() {
    const { live } = await monitor.refresh();
    const warned = [];
    for (const device of live) {
      const level = alertLevel(device);
      if (level === null) continue;
      if (level > lowPercent) { alerted.delete(device.id); continue; }
      if (alerted.has(device.id)) continue;
      alerted.add(device.id);
      warned.push(`${deviceName(device)} ${percent(level)}`);
      notify(`${deviceName(device)} battery is at ${percent(level)}`);
    }
    return warned;
  }

  // A check must never throw out of a timer or a Bluetooth event.
  const safeCheck = () => check().catch(error => console.warn(`[Bluetooth battery] low-battery check failed: ${String(error)}`));

  function start() {
    if (timer || onConnected || lowPercent === 0) return api;
    monitor.load();
    onConnected = () => hs.timer.doAfter(CONNECT_SETTLE_SECONDS, safeCheck);
    hs.bluetooth.on('connected', onConnected);
    timer = hs.timer.doEvery(checkMinutes * 60, safeCheck);
    safeCheck();
    return api;
  }

  function stop() {
    if (timer) timer.stop();
    timer = null;
    if (onConnected) hs.bluetooth.off('connected', onConnected);
    onConnected = null;
    return api;
  }

  const api = { start, stop, check, getState: () => ({ active: !!timer, lowPercent, checkMinutes, alerted: [...alerted] }) };
  return api;
}

module.exports = {
  createBatteryMonitor, createBluetoothBattery, createLowBatteryAlerts,
  describe, describeMac, macInfo, alertLevel, deviceKind, readDevices, parseAccessoryPower, normalize, ago,
};
