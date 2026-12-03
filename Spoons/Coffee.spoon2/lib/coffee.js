// Coffee implementation — the Hammerspoon 2 port of necrom4's v1 Coffee Spoon,
// which `init.lua` loaded with `durations = { 15, 30, 60, 120, 300 }` and started.
//
// This file is the Spoon's own implementation and lives inside the bundle; see
// ../init.js for the Spoon surface. It has no requires at all, so the bundle is
// self-contained and installable on its own.
//
// Three things are exported here and they are easy to confuse:
//
//   createCoffee()                 the full Spoon: menubar item, countdown title,
//                                  duration menu, persistence, power watchers.
//                                  This is the v1-parity implementation.
//   createCaffeinateSpoonAdapter() a small wrapper that adds *timed expiry* on top
//                                  of any object exposing setState(bool). The
//                                  Hyper+A Actions Grid uses it for its fixed
//                                  15/30/60/120/300-minute choices.
//   createCaffeinateActions()      the GridCraft rows for that Actions Grid submenu.
//
// Importing this file is inert. Call controller.start() only during an approved
// config activation; it restores the saved session and adds a menu-bar item.

const SETTINGS_KEY = 'Coffee';
const DEFAULT_DURATIONS = [15, 30, 60, 120, 300];
const LOW_BATTERY_THRESHOLD = 15;
const UNIT_SECONDS = { s: 1, m: 60, h: 3600, d: 86400 };
// The copied Caffeine Spoon provides the sleep-prevention assertion; this small
// adapter adds timed expiry for the Actions Grid's fixed-duration choices.
// Constructing it is inert. The Spoon itself is loaded and started by init.js.
function createCaffeinateSpoonAdapter(spoon, api = globalThis.hs, { keepDisplayAwake = false } = {}) {
  if (!spoon || typeof spoon.setState !== 'function') {
    throw new TypeError('Caffeine Spoon must expose setState()');
  }
  if (keepDisplayAwake && typeof spoon.setKeepDisplayAwake !== 'function') {
    throw new TypeError('keepDisplayAwake needs a target that exposes setKeepDisplayAwake()');
  }
  if (!api || !api.timer || typeof api.timer.doAfter !== 'function') {
    throw new TypeError('Caffeine Spoon adapter requires hs.timer.doAfter()');
  }

  let activeTimer = null;
  let generation = 0;
  // A target that runs its own timed sessions (the Coffee Spoon) must get the
  // minutes. Turning it on indefinitely and expiring it from an in-memory timer here
  // loses the countdown, and a reload drops the timer while the target restores
  // its saved indefinite session, so the Mac stays awake until turned off by hand.
  const ownsTimedSessions = typeof spoon.startSession === 'function' && typeof spoon.endSession === 'function';

  function startSession(minutes) {
    const timed = minutes !== undefined && minutes !== null;
    if (timed && (!Number.isSafeInteger(minutes) || minutes <= 0 || minutes > Math.floor(Number.MAX_SAFE_INTEGER / 60))) {
      throw new TypeError('Caffeinate duration must be a positive safe integer number of minutes');
    }
    const token = generation + 1;
    let nextTimer = null;
    if (timed && !ownsTimedSessions) {
      nextTimer = api.timer.doAfter(minutes * 60, () => {
        if (generation !== token) return;
        activeTimer = null;
        generation += 1;
        try {
          spoon.setState(false);
        } catch (error) {
          console.error(`[Caffeine] Could not end timed session: ${String(error)}`);
        }
      });
      if (!nextTimer || typeof nextTimer.stop !== 'function') {
        throw new TypeError('hs.timer.doAfter() did not return a stoppable timer');
      }
    }

    try {
      // Before the session starts, so Coffee takes the display assertion directly.
      // This turns on Coffee's persisted "Keep display awake" setting, which the
      // menubar shows checked and which applies to later menubar sessions too.
      if (keepDisplayAwake) spoon.setKeepDisplayAwake(true);
      if (ownsTimedSessions) spoon.startSession(timed ? minutes : undefined);
      else spoon.setState(true);
    } catch (error) {
      if (nextTimer) nextTimer.stop();
      throw error;
    }

    const previousTimer = activeTimer;
    generation = token;
    activeTimer = nextTimer;
    if (previousTimer && previousTimer !== nextTimer) {
      try {
        previousTimer.stop();
      } catch (error) {
        console.warn(`[Caffeine] Previous expiry timer did not stop cleanly: ${String(error)}`);
      }
    }
    return controller;
  }

  function endSession() {
    const previousTimer = activeTimer;
    activeTimer = null;
    generation += 1;
    let timerError = null;
    if (previousTimer) {
      try {
        previousTimer.stop();
      } catch (error) {
        timerError = error;
      }
    }
    if (ownsTimedSessions) spoon.endSession();
    else spoon.setState(false);
    if (timerError) throw timerError;
    return controller;
  }

  const controller = {
    startSession,
    endSession,
    getState: () => ({ timerActive: !!activeTimer, generation }),
  };
  return controller;
}

function formatClock(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
    : `${minutes}:${String(remainder).padStart(2, '0')}`;
}

function durationLabel(minutes) {
  if (minutes % 60 !== 0) return `${minutes} minutes`;
  const hours = minutes / 60;
  return `${hours}${hours === 1 ? ' hour' : ' hours'}`;
}

function parseDuration(input) {
  const text = String(input || '').toLowerCase().replace(/\s/g, '');
  if (/^\d+$/.test(text)) {
    const seconds = Number(text) * 60;
    return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
  }
  let offset = 0;
  let seconds = 0;
  while (offset < text.length) {
    const match = /^(\d+)([smhd])/.exec(text.slice(offset));
    if (!match) return null;
    seconds += Number(match[1]) * UNIT_SECONDS[match[2]];
    offset += match[0].length;
  }
  return seconds > 0 && Number.isFinite(seconds) ? seconds : null;
}

function parseTimeOfDay(input, now = new Date()) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(input || '').replace(/\s/g, ''));
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  const target = new Date(now.getTime());
  target.setHours(hours, minutes, 0, 0);
  if (target.getTime() <= now.getTime()) target.setDate(target.getDate() + 1);
  return target.getTime();
}

function createCoffee(api = globalThis.hs, options = {}) {
  if (!api || !api.power || typeof api.power.preventSleep !== 'function' ||
      typeof api.power.allowSleep !== 'function' ||
      typeof api.power.on !== 'function' || typeof api.power.off !== 'function' ||
      !api.userdefaults || typeof api.userdefaults.get !== 'function' || typeof api.userdefaults.set !== 'function' ||
      !api.timer || typeof api.timer.doEvery !== 'function' || !api.menubar || typeof api.menubar.create !== 'function' ||
      !api.ui || typeof api.ui.textPrompt !== 'function') {
    throw new TypeError('Coffee requires documented Hammerspoon 2 power, userdefaults, timer, menubar, and text-prompt APIs');
  }

  const durations = Array.isArray(options.durations) ? options.durations.slice() : DEFAULT_DURATIONS.slice();
  if (!durations.length || durations.some(value => !Number.isInteger(value) || value <= 0)) {
    throw new TypeError('Coffee durations must be positive integer minutes');
  }
  const lowBatteryThreshold = Number.isFinite(options.lowBatteryThreshold)
    ? options.lowBatteryThreshold : LOW_BATTERY_THRESHOLD;
  if (lowBatteryThreshold < 0 || lowBatteryThreshold > 100) throw new TypeError('Coffee battery threshold must be between 0 and 100');

  let session = null; // null = off; 0 = indefinite; otherwise end time in epoch milliseconds
  let keepDisplayAwake = false;
  let endOnLowBattery = false;
  let activeAssertion = null;
  let menuBarItem = null;
  let ticker = null;
  let started = false;
  let cleanupPending = false;
  let systemWillPowerOffRegistered = false;
  let batteryChangeRegistered = false;

  function notify(message) {
    if (api.notify && typeof api.notify.show === 'function') api.notify.show('Coffee', message);
    else console.warn(`[Coffee] ${message}`);
  }

  function remainingSeconds() {
    if (session === null || session === 0) return null;
    return Math.max(0, Math.floor((session - Date.now()) / 1000));
  }

  function title() {
    if (session === null) return '○';
    const left = remainingSeconds();
    return left === null ? '●' : `● ${formatClock(left)}`;
  }

  function save() {
    const saved = { keepDisplayAwake, endOnLowBattery };
    if (session !== null) saved.session = session;
    api.userdefaults.set(SETTINGS_KEY, saved);
  }

  function releaseAssertion() {
    if (!activeAssertion) return;
    api.power.allowSleep(activeAssertion);
    activeAssertion = null;
  }

  function syncAssertion() {
    const desired = session === null ? null : (keepDisplayAwake ? 'display' : 'systemIdle');
    if (activeAssertion && activeAssertion !== desired) releaseAssertion();
    if (desired && activeAssertion !== desired) {
      if (api.power.preventSleep(desired)) activeAssertion = desired;
      else console.error(`[Coffee] Could not prevent ${desired} sleep`);
    }
  }

  function updateMenuBar() {
    if (menuBarItem) menuBarItem.title = title();
  }

  function apply() {
    syncPowerListeners();
    syncAssertion();
    if (session !== null && session !== 0) {
      if (!ticker) ticker = api.timer.doEvery(1, tick);
      else if (typeof ticker.start === 'function') ticker.start();
    } else if (ticker) {
      ticker.stop();
    }
    updateMenuBar();
  }

  function syncPowerListeners() {
    const wantBatteryChange = started && session !== null && endOnLowBattery;
    if (wantBatteryChange && !batteryChangeRegistered) {
      try {
        api.power.on('change', checkLowBattery);
        batteryChangeRegistered = true;
      } catch (error) {
        console.error(`[Coffee] Could not register battery listener: ${String(error)}`);
      }
    } else if (!wantBatteryChange && batteryChangeRegistered) {
      try {
        api.power.off('change', checkLowBattery);
        batteryChangeRegistered = false;
      } catch (error) {
        console.error(`[Coffee] Could not remove battery listener: ${String(error)}`);
      }
    }
  }

  function setSession(value) {
    session = value;
    save();
    apply();
  }

  function endSession() {
    setSession(null);
    return controller;
  }

  function startSession(minutes) {
    setSession(Number.isFinite(minutes) ? Date.now() + minutes * 60000 : 0);
    return controller;
  }

  function startSessionUntil(epochMilliseconds) {
    if (!Number.isFinite(epochMilliseconds) || epochMilliseconds <= Date.now()) return endSession();
    setSession(epochMilliseconds);
    return controller;
  }

  function toggle() {
    return session !== null ? endSession() : startSession();
  }

  function setKeepDisplayAwake(value) {
    keepDisplayAwake = !!value;
    save();
    apply();
  }

  function setEndOnLowBattery(value) {
    endOnLowBattery = !!value;
    save();
    apply();
  }

  function checkLowBattery() {
    if (session === null || !endOnLowBattery || api.power.powerSource !== 'battery') return;
    const percentage = api.power.percentage;
    if (Number.isFinite(percentage) && percentage >= 0 && percentage <= lowBatteryThreshold) endSession();
  }

  function tick() {
    if (remainingSeconds() === 0) {
      endSession();
      return;
    }
    updateMenuBar();
  }

  function showDurationPrompt() {
    api.ui.textPrompt('Stay awake for how long?')
      .informativeText('Use minutes or a duration such as 45m, 1h30m, or 2d4h.')
      .defaultText('1h')
      .buttons(['Start', 'Cancel'])
      .onButton((buttonIndex, text) => {
        if (buttonIndex !== 0) return;
        const seconds = parseDuration(text);
        if (seconds) startSessionUntil(Date.now() + seconds * 1000);
        else notify('Duration not understood; try 90, 45m, 1h30m, or 2d4h');
      })
      .show();
  }

  function showUntilPrompt() {
    const now = new Date();
    const defaultTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    api.ui.textPrompt('Stay awake until when?')
      .informativeText('Enter a local time such as 18:30.')
      .defaultText(defaultTime)
      .buttons(['Start', 'Cancel'])
      .onButton((buttonIndex, text) => {
        if (buttonIndex !== 0) return;
        const target = parseTimeOfDay(text);
        if (target) startSessionUntil(target);
        else notify('Time not understood; enter a time such as 18:30');
      })
      .show();
  }

  function buildMenu() {
    const items = [];
    if (session !== null) {
      const left = remainingSeconds();
      items.push({ title: left === null ? 'Awake indefinitely' : `Awake for ${formatClock(left)}`, disabled: true });
      items.push({ title: '-' });
    }
    items.push({ title: 'Indefinitely', checked: session === 0, fn: () => startSession() });
    for (const minutes of durations) {
      items.push({ title: durationLabel(minutes), fn: () => startSession(minutes) });
    }
    items.push({ title: 'Custom…', fn: showDurationPrompt });
    items.push({ title: 'Until…', fn: showUntilPrompt });
    items.push({ title: '-' });
    items.push({ title: 'Keep display awake', checked: keepDisplayAwake, fn: () => setKeepDisplayAwake(!keepDisplayAwake) });
    items.push({ title: 'End on low battery', checked: endOnLowBattery, fn: () => setEndOnLowBattery(!endOnLowBattery) });
    if (session !== null) {
      items.push({ title: '-' });
      items.push({ title: 'Turn off', fn: endSession });
    }
    return items;
  }

  function restoreSavedState() {
    const saved = api.userdefaults.get(SETTINGS_KEY) || {};
    keepDisplayAwake = saved.keepDisplayAwake === true;
    endOnLowBattery = saved.endOnLowBattery === true;
    session = Number.isFinite(saved.session) ? saved.session : null;
    if (session !== null && session !== 0 && session <= Date.now()) session = null;
  }

  function onSystemWillPowerOff() {
    if (session !== null) endSession();
  }

  function removeRegisteredListeners() {
    if (batteryChangeRegistered) {
      try {
        api.power.off('change', checkLowBattery);
        batteryChangeRegistered = false;
      } catch (error) {
        console.error(`[Coffee] Could not remove battery listener: ${String(error)}`);
      }
    }
    if (systemWillPowerOffRegistered) {
      try {
        api.power.off('systemWillPowerOff', onSystemWillPowerOff);
        systemWillPowerOffRegistered = false;
      } catch (error) {
        console.error(`[Coffee] Could not remove power-off listener: ${String(error)}`);
      }
    }
  }

  function start() {
    if (started) return controller;
    if (cleanupPending) throw new Error('Coffee cleanup is incomplete; call stop() to retry before starting again');
    restoreSavedState();
    try {
      if (!systemWillPowerOffRegistered) {
        api.power.on('systemWillPowerOff', onSystemWillPowerOff);
        systemWillPowerOffRegistered = true;
      }
      menuBarItem = api.menubar.create();
      menuBarItem.title = title();
      menuBarItem.setTooltip('Coffee — keep the Mac awake');
      menuBarItem.setMenu(buildMenu);
      started = true;
      apply();
      if (session !== null && endOnLowBattery) checkLowBattery();
      return controller;
    } catch (error) {
      started = false;
      removeRegisteredListeners();
      try {
        releaseAssertion();
      } catch (assertionError) {
        console.error(`[Coffee] Could not release sleep assertion after partial start: ${String(assertionError)}`);
      }
      if (ticker) {
        try { ticker.stop(); ticker = null; } catch (stopError) {
          console.error(`[Coffee] Could not stop partial timer: ${String(stopError)}`);
        }
      }
      if (menuBarItem) {
        try { menuBarItem.destroy(); menuBarItem = null; } catch (destroyError) {
          console.error(`[Coffee] Could not destroy partial menu item: ${String(destroyError)}`);
        }
      }
      cleanupPending = batteryChangeRegistered || systemWillPowerOffRegistered ||
        activeAssertion !== null || ticker !== null || menuBarItem !== null;
      console.error(`[Coffee] Could not start: ${String(error)}`);
      throw error;
    }
  }

  function stop() {
    started = false;
    removeRegisteredListeners();
    try {
      endSession();
    } catch (error) {
      console.error(`[Coffee] Could not end session cleanly: ${String(error)}`);
    }
    if (ticker) {
      try { ticker.stop(); ticker = null; } catch (error) {
        console.error(`[Coffee] Could not stop timer: ${String(error)}`);
      }
    }
    if (menuBarItem) {
      try { menuBarItem.destroy(); menuBarItem = null; } catch (error) {
        console.error(`[Coffee] Could not destroy menu item: ${String(error)}`);
      }
    }
    cleanupPending = batteryChangeRegistered || systemWillPowerOffRegistered ||
      activeAssertion !== null || ticker !== null || menuBarItem !== null;
    return controller;
  }

  const controller = {
    start, stop, toggle, startSession, startSessionUntil, endSession,
    setKeepDisplayAwake, setEndOnLowBattery,
    getState: () => ({ session, keepDisplayAwake, endOnLowBattery, started, cleanupPending }),
  };
  return controller;
}

function createCaffeinateActions({ GridCraft, coffee, usageTracker } = {}) {
  if (!GridCraft || !GridCraft.Action || typeof GridCraft.Action.new !== 'function' ||
      !GridCraft.Icon || typeof GridCraft.Icon.phosphor !== 'function') {
    throw new TypeError('GridCraft Action and Icon APIs are required');
  }
  if (!coffee || typeof coffee.startSession !== 'function' || typeof coffee.endSession !== 'function') {
    throw new TypeError('A Caffeinate controller is required');
  }
  const record = (key, description) => {
    if (usageTracker && typeof usageTracker.record === 'function') usageTracker.record('caffeinate', key, description);
  };
  const action = (key, description, handler, icon) => GridCraft.Action.new({ key, description, handler, icon });
  return [
    [
      action('1', '15 minutes', () => { record('1', '15 minutes'); coffee.startSession(15); }, GridCraft.Icon.phosphor('clock', 'regular')),
      action('2', '30 minutes', () => { record('2', '30 minutes'); coffee.startSession(30); }, GridCraft.Icon.phosphor('clock', 'regular')),
      action('3', '1 hour', () => { record('3', '1 hour'); coffee.startSession(60); }, GridCraft.Icon.phosphor('clock', 'regular')),
    ],
    [
      action('4', '2 hours', () => { record('4', '2 hours'); coffee.startSession(120); }, GridCraft.Icon.phosphor('clock', 'regular')),
      action('5', '5 hours', () => { record('5', '5 hours'); coffee.startSession(300); }, GridCraft.Icon.phosphor('clock', 'regular')),
      action('i', 'Indefinitely', () => { record('i', 'Indefinitely'); coffee.startSession(); }, GridCraft.Icon.phosphor('infinity', 'regular')),
    ],
    [action('s', 'Stop Caffeinate', () => { record('s', 'Stop Caffeinate'); coffee.endSession(); }, GridCraft.Icon.phosphor('stop-circle', 'regular'))],
  ];
}

module.exports = { createCoffee, createCaffeinateSpoonAdapter, createCaffeinateActions, parseDuration, parseTimeOfDay };
