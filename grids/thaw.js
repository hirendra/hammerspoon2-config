'use strict';

// Cached Thaw menu-bar launcher. A live list request is made on first use, then
// refreshed in the background; Hyper+' renders only the in-memory snapshot.
const { requireGridCraft } = require('../modules/grid-cards.js');

const CACHE_KEY = 'thaw-menu-items-cache-v1';
const CACHE_VERSION = 1;
const REFRESH_SECONDS = 600;
const REQUEST_TIMEOUT_SECONDS = 20;
const SECTION_ORDER = { visible: 0, hidden: 1, alwaysHidden: 2, unknown: 3 };
const CALLBACK_EVENT = 'thaw-items';

function createThawGridController({ GridCraft, gridConfig, hs }) {
  requireGridCraft(GridCraft, ['Action.new', 'Grid.new', 'Icon.forApplication', 'Icon.fromMacIcon', 'Icon.phosphor']);
  if (!gridConfig || !gridConfig.hotkeys || !Array.isArray(gridConfig.hotkeys.hyper) ||
      !gridConfig.thaw || !Number.isInteger(gridConfig.thaw.columns) ||
      gridConfig.thaw.columns < 1 || !Array.isArray(gridConfig.thaw.items) ||
      typeof gridConfig.createGridConfig !== 'function') {
    throw new Error('gridConfig.hotkeys.hyper, thaw.columns/items, and createGridConfig are required');
  }
  const configuredKeys = new Set();
  for (const item of gridConfig.thaw.items) {
    if (!item || typeof item !== 'object' || typeof item.key !== 'string' || !/^[0-9a-z]$/i.test(item.key)) {
      throw new Error('Every Thaw grid slot must have a single alphanumeric trigger key');
    }
    if (configuredKeys.has(item.key)) throw new Error(`Duplicate Thaw grid trigger key: ${item.key}`);
    configuredKeys.add(item.key);
  }
  if (!hs || !hs.hotkey || typeof hs.hotkey.bind !== 'function' ||
      typeof hs.hotkey.assignable !== 'function' || typeof hs.hotkey.getHotkeys !== 'function' ||
      !hs.urlevent || typeof hs.urlevent.bind !== 'function' || typeof hs.urlevent.openURL !== 'function' ||
      !hs.userdefaults || typeof hs.userdefaults.get !== 'function' || typeof hs.userdefaults.set !== 'function' ||
      !hs.timer || typeof hs.timer.doEvery !== 'function' || typeof hs.timer.doAfter !== 'function') {
    throw new Error('Thaw grid requires Hammerspoon 2 hotkey, URL, userdefaults, and timer APIs');
  }

  // The configured trigger map and column count are authoritative.
  const columns = gridConfig.thaw.columns;
  const hyperMods = gridConfig.hotkeys.hyper.slice();
  const state = {
    started: false,
    rootHotkey: null,
    refreshTimer: null,
    activeGrid: null,
    callbackBound: false,
    pending: new Map(),
    nextRequest: 0,
    iconCache: new Map(),
    snapshot: readSnapshot(),
  };

  const notify = require('../modules/notify.js').notifier(hs, 'Thaw', 'Thaw grid');

  function readSnapshot() {
    try {
      const value = hs.userdefaults.get(CACHE_KEY);
      if (!value || typeof value !== 'object' || value.version !== CACHE_VERSION ||
          !Number.isFinite(value.fetchedAt) || !Array.isArray(value.items)) return null;
      const items = normalizeItems(value.items);
      return { version: CACHE_VERSION, fetchedAt: value.fetchedAt, items };
    } catch (error) {
      console.warn(`[Thaw grid] Ignoring unreadable cached item list: ${String(error)}`);
      return null;
    }
  }

  function normalizeItems(items) {
    const seen = new Set();
    const normalized = [];
    for (const raw of items) {
      if (!raw || typeof raw !== 'object') continue;
      const id = typeof raw.id === 'string' ? raw.id.trim() : '';
      const name = typeof raw.name === 'string' ? raw.name.trim() : '';
      if (!id || !name || seen.has(id)) continue;
      seen.add(id);
      const section = Object.prototype.hasOwnProperty.call(SECTION_ORDER, raw.section) ? raw.section : 'unknown';
      const bundleId = typeof raw.bundleId === 'string' && raw.bundleId.trim() ? raw.bundleId.trim() : null;
      normalized.push({ id, name, section, ...(bundleId ? { bundleId } : {}) });
    }
    return normalized;
  }

  function makeSnapshot(items) {
    return { version: CACHE_VERSION, fetchedAt: Date.now(), items: normalizeItems(items) };
  }

  function saveSnapshot(snapshot) {
    try {
      // Plain property-list data only; HSImage objects stay in the in-memory cache.
      hs.userdefaults.set(CACHE_KEY, snapshot);
      state.snapshot = snapshot;
      return true;
    } catch (error) {
      console.warn(`[Thaw grid] Could not persist item cache: ${String(error)}`);
      state.snapshot = snapshot;
      return false;
    }
  }

  function iconFromConfiguration(iconSpec) {
    if (typeof iconSpec !== 'string' || !iconSpec) return null;
    if (iconSpec.startsWith('phosphor:')) {
      const descriptor = iconSpec.slice('phosphor:'.length);
      const weightMatch = descriptor.match(/-(bold|regular)$/);
      const weight = weightMatch ? weightMatch[1] : 'regular';
      const name = weightMatch ? descriptor.slice(0, -(weight.length + 1)) : descriptor;
      return GridCraft.Icon.phosphor(name, weight);
    }
    return GridCraft.Icon.fromMacIcon(iconSpec);
  }

  function iconFor(item, configured) {
    const iconSpec = configured && configured.icon;
    const cacheKey = iconSpec ? `configured:${iconSpec}` : item.bundleId ? `bundle:${item.bundleId}` : `item:${item.id}`;
    if (!state.iconCache.has(cacheKey)) {
      let icon = null;
      if (iconSpec) {
        try { icon = iconFromConfiguration(iconSpec); } catch (error) {
          console.warn(`[Thaw grid] Configured app icon lookup failed for ${iconSpec}: ${String(error)}`);
        }
      }
      if (!icon && item.bundleId) {
        try { icon = GridCraft.Icon.forApplication(item.bundleId, true); } catch (error) {
          console.warn(`[Thaw grid] App icon lookup failed for ${item.bundleId}: ${String(error)}`);
        }
      }
      state.iconCache.set(cacheKey, icon || GridCraft.Icon.phosphor('app-window', 'regular'));
    }
    return state.iconCache.get(cacheKey);
  }

  function encode(value) {
    return encodeURIComponent(String(value)).replace(/[!'()*]/g, character =>
      `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
  }

  function nextRequestId(kind) {
    state.nextRequest++;
    return `thaw-${kind}-${Date.now()}-${state.nextRequest}`;
  }

  function callbackURL(requestId) {
    return `hammerspoon2://${CALLBACK_EVENT}?requestId=${encode(requestId)}`;
  }

  function trackRequest(requestId, entry) {
    state.pending.set(requestId, entry);
    entry.timeoutTimer = hs.timer.doAfter(REQUEST_TIMEOUT_SECONDS, () => {
      if (state.pending.get(requestId) !== entry) return;
      state.pending.delete(requestId);
      if (entry.openWhenReady && !state.snapshot) notify('Thaw did not return the item list before the request timed out.');
      else console.warn('[Thaw grid] Background item-list refresh timed out; keeping the last good cache');
    });
  }

  function clearRequest(requestId) {
    const entry = state.pending.get(requestId);
    if (!entry) return null;
    state.pending.delete(requestId);
    if (entry.timeoutTimer && typeof entry.timeoutTimer.stop === 'function') {
      try { entry.timeoutTimer.stop(); } catch (_) {}
    }
    return entry;
  }

  function requestList(openWhenReady = false) {
    if (!state.started || Array.from(state.pending.values()).some(entry => entry.kind === 'list')) return false;
    const requestId = nextRequestId('list');
    const request = { kind: 'list', openWhenReady };
    trackRequest(requestId, request);
    const callback = encode(callbackURL(requestId));
    const url = `thaw://list-items?callback=${callback}&requestId=${encode(requestId)}`;
    let opened = false;
    try { opened = hs.urlevent.openURL(url) === true; } catch (error) {
      console.warn(`[Thaw grid] Could not request Thaw items: ${String(error)}`);
    }
    if (!opened) {
      clearRequest(requestId);
      notify('Could not contact Thaw to refresh the menu-bar items.');
      return false;
    }
    return true;
  }

  function requestActivation(item) {
    // Thaw supports fire-and-forget activation. Do not request a response callback:
    // Thaw opens that callback in this app, which can steal focus from the item menu.
    const url = `thaw://activate-item?item-id=${encode(item.id)}`;
    let opened = false;
    try { opened = hs.urlevent.openURL(url) === true; } catch (error) {
      console.warn(`[Thaw grid] Could not activate ${item.id}: ${String(error)}`);
    }
    if (!opened) notify(`Could not send the activation request for “${item.name}”.`);
    try { require('../modules/usage-tracker.js').record('thaw', item.id, item.name); } catch (error) {
      console.warn(`[Thaw grid] Usage tracking failed: ${String(error)}`);
    }
    return opened;
  }

  function parseResponse(params) {
    if (!params || typeof params.data !== 'string') return null;
    try { return JSON.parse(params.data); } catch (_) { return null; }
  }

  function handleCallback(_eventName, params = {}) {
    const requestId = params && params.requestId;
    if (typeof requestId !== 'string' || !state.pending.has(requestId)) return false;
    const pending = state.pending.get(requestId);
    const response = parseResponse(params);
    if (!response || response.requestId !== requestId || typeof response.operation !== 'string') {
      console.warn('[Thaw grid] Ignoring malformed or mismatched callback payload');
      return false;
    }
    clearRequest(requestId);
    if (response.operation !== 'list-items' || response.status !== 'success' ||
        !response.data || !Array.isArray(response.data.items)) {
      const detail = response.details || response.error || 'Thaw did not return an item list';
      if (pending.openWhenReady || !state.snapshot) notify(`Thaw item refresh failed: ${detail}`);
      else console.warn(`[Thaw grid] Item-list refresh failed; keeping the last good cache: ${detail}`);
      return false;
    }
    const snapshot = makeSnapshot(response.data.items);
    saveSnapshot(snapshot);
    // Resolve only the curated menu's icons now, not in the Hyper+' key handler.
    warmConfiguredIcons(snapshot.items);
    if (pending.openWhenReady && !state.activeGrid && state.started) openGrid();
    return true;
  }

  function normalizeName(value) {
    return String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  function findConfiguredItem(configured, items) {
    const thawIds = Array.isArray(configured.thawIds) ? configured.thawIds.filter(id => typeof id === 'string') : [];
    if (thawIds.length) {
      const ids = new Set(thawIds);
      const explicitMatches = new Map(items.filter(item => ids.has(item.id)).map(item => [item.id, item]));
      return explicitMatches.size === 1 ? explicitMatches.values().next().value : null;
    }
    const aliases = [configured.item, configured.name, ...(Array.isArray(configured.aliases) ? configured.aliases : [])]
      .map(normalizeName).filter(Boolean);
    const matches = new Map();
    for (const item of items) {
      if (aliases.includes(normalizeName(item.name))) matches.set(item.id, item);
    }
    return matches.size === 1 ? matches.values().next().value : null;
  }

  function configuredMatches(items) {
    const usedIds = new Set();
    return gridConfig.thaw.items.map(configured => {
      if (configured.empty) return { configured, item: null };
      const item = findConfiguredItem(configured, items);
      if (!item || usedIds.has(item.id)) return { configured, item: null };
      usedIds.add(item.id);
      return { configured, item };
    });
  }

  function warmConfiguredIcons(items) {
    for (const { configured, item } of configuredMatches(items)) if (item) iconFor(item, configured);
  }

  function buildRows() {
    const snapshot = state.snapshot;
    const items = snapshot ? snapshot.items : [];
    const actions = configuredMatches(items).map(({ configured, item }) => {
      if (!item) return GridCraft.Action.new({ key: configured.key, empty: true });
      return GridCraft.Action.new({
        key: configured.key,
        description: configured.name || configured.item,
        icon: iconFor(item, configured),
        handler: () => requestActivation(item),
      });
    });
    const rows = [];
    for (let index = 0; index < actions.length; index += columns) rows.push(actions.slice(index, index + columns));
    return rows;
  }

  function setRootEnabled(enabled) {
    if (!state.rootHotkey) return false;
    try {
      if (enabled) {
        if (state.rootHotkey.enable() !== true) return false;
        return typeof state.rootHotkey.isEnabled !== 'function' || state.rootHotkey.isEnabled() === true;
      }
      state.rootHotkey.disable();
      return typeof state.rootHotkey.isEnabled !== 'function' || state.rootHotkey.isEnabled() === false;
    } catch (error) {
      console.warn(`[Thaw grid] Could not ${enabled ? 'enable' : 'disable'} Hyper+': ${String(error)}`);
      return false;
    }
  }

  function openGrid() {
    if (!state.started || !state.snapshot) return false;
    if (!setRootEnabled(false)) {
      console.warn('[Thaw grid] Root trigger disable failed before opening the grid');
      return false;
    }
    let grid = null;
    try {
      const rows = buildRows();
      grid = GridCraft.Grid.new([], null, rows, 'Thaw', gridConfig.createGridConfig(GridCraft));
      if (!grid || !grid.modal || typeof grid.modal.bind !== 'function' || typeof grid.start !== 'function' || typeof grid.stop !== 'function') {
        throw new Error('GridCraft did not return a startable modal grid');
      }
      // The controller owns the global root key; mirror GridCraft's root-close behavior in the modal.
      grid.modal.bind(hyperMods, "'", () => grid.stop());
      const originalStop = grid.stop;
      grid.stop = function (...args) {
        const result = originalStop.apply(grid, args);
        if (state.activeGrid === grid) state.activeGrid = null;
        if (state.started) setRootEnabled(true);
        return result;
      };
      state.activeGrid = grid;
      grid.start();
      return true;
    } catch (error) {
      if (grid && typeof grid.destroy === 'function') {
        try { grid.destroy(); } catch (_) {}
      }
      state.activeGrid = null;
      if (state.started) setRootEnabled(true);
      console.error(`[Thaw grid] Could not open Thaw item grid: ${String(error)}`);
      return false;
    }
  }

  function openRoot() {
    if (!state.started || state.activeGrid) return false;
    if (state.snapshot) {
      const opened = openGrid();
      if (opened && Date.now() - state.snapshot.fetchedAt >= REFRESH_SECONDS * 1000) requestList();
      return opened;
    }
    notify('Loading the Thaw menu-bar item list for the first time…');
    return requestList(true);
  }

  function refreshIfStale() {
    if (!state.started || !state.snapshot) return false;
    if (Date.now() - state.snapshot.fetchedAt < REFRESH_SECONDS * 1000) return false;
    return requestList();
  }

  function start() {
    if (state.started) return controller;
    const modifiers = hyperMods.map(String).map(value => value.toLowerCase()).sort().join('+');
    const duplicate = hs.hotkey.getHotkeys().some(item =>
      String(item.key) === "'" && Array.isArray(item.mods) &&
      item.mods.map(String).map(value => value.toLowerCase()).sort().join('+') === modifiers);
    if (duplicate) throw new Error("Hyper+' is already registered in Hammerspoon 2");
    if (!hs.hotkey.assignable(hyperMods, "'")) throw new Error("Hyper+' is unavailable at the macOS level");

    state.started = true;
    try {
      hs.urlevent.bind(CALLBACK_EVENT, handleCallback);
      state.callbackBound = true;
      state.rootHotkey = hs.hotkey.bind(hyperMods, "'", openRoot);
      if (!state.rootHotkey) throw new Error("Could not bind Hyper+'");
      state.refreshTimer = hs.timer.doEvery(REFRESH_SECONDS, refreshIfStale);
      if (!state.refreshTimer) throw new Error('Could not create the Thaw cache refresh timer');
      if (gridConfig.keybindings && typeof gridConfig.keybindings.registerGrid === 'function') {
        gridConfig.keybindings.registerGrid('hyper', "'", 'Thaw', 'Cached menu-bar items and Thaw activation');
      }
      if (state.snapshot) warmConfiguredIcons(state.snapshot.items);
      refreshIfStale();
      return controller;
    } catch (error) {
      stop();
      throw error;
    }
  }

  function stop() {
    state.started = false;
    if (state.refreshTimer) { try { state.refreshTimer.stop(); } catch (_) {} state.refreshTimer = null; }
    if (state.activeGrid) {
      const grid = state.activeGrid;
      state.activeGrid = null;
      try { grid.destroy(); } catch (error) { console.warn(`[Thaw grid] Grid cleanup failed: ${String(error)}`); }
    }
    if (state.rootHotkey) {
      try { state.rootHotkey.destroy(); } catch (error) { console.warn(`[Thaw grid] Hotkey cleanup failed: ${String(error)}`); }
      state.rootHotkey = null;
    }
    if (state.callbackBound) {
      try { hs.urlevent.bind(CALLBACK_EVENT, null); } catch (error) {
        console.warn(`[Thaw grid] Callback cleanup failed: ${String(error)}`);
      }
      state.callbackBound = false;
    }
    for (const requestId of Array.from(state.pending.keys())) clearRequest(requestId);
    return true;
  }

  const controller = {
    start,
    stop,
    getState() {
      return {
        started: state.started,
        hasCache: !!state.snapshot,
        itemCount: state.snapshot ? state.snapshot.items.length : 0,
        fetchedAt: state.snapshot ? state.snapshot.fetchedAt : null,
        refreshInFlight: Array.from(state.pending.values()).some(entry => entry.kind === 'list'),
        pageOpen: !!state.activeGrid,
      };
    },
    refresh() { return requestList(); },
  };
  return controller;
}

module.exports = { createThawGridController, CACHE_KEY, REFRESH_SECONDS };
