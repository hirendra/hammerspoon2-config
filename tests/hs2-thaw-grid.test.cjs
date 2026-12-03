const test = require('node:test');
const assert = require('node:assert/strict');
const GRID_CONFIG = require('../modules/grid-config.js');

function makeHarness(savedCache = null) {
  const openedURLs = [];
  const boundURLs = new Map();
  const hotkeys = [];
  const intervals = [];
  const delays = [];
  const grids = [];
  const written = new Map();
  if (savedCache) written.set('thaw-menu-items-cache-v1', savedCache);

  const hs = {
    hotkey: {
      getHotkeys: () => [],
      assignable: () => true,
      bind(mods, key, callback) {
        const handle = {
          mods, key, callback, enabled: true, destroyed: false,
          enable() { this.enabled = true; return true; },
          disable() { this.enabled = false; },
          isEnabled() { return this.enabled; },
          destroy() { this.destroyed = true; return true; },
          trigger() { if (this.enabled) return this.callback(); },
        };
        hotkeys.push(handle);
        return handle;
      },
    },
    urlevent: {
      bind(name, callback) { if (callback) boundURLs.set(name, callback); else boundURLs.delete(name); },
      openURL(url) { openedURLs.push(url); return true; },
    },
    userdefaults: {
      get(key) { return written.get(key) ?? null; },
      set(key, value) { written.set(key, value); },
    },
    timer: {
      doEvery(seconds, callback) {
        const timer = { seconds, callback, stopped: false, stop() { this.stopped = true; } };
        intervals.push(timer);
        return timer;
      },
      doAfter(seconds, callback) {
        const timer = { seconds, callback, stopped: false, stop() { this.stopped = true; } };
        delays.push(timer);
        return timer;
      },
    },
    notify: { show(_title, message) { hs.lastNotice = message; } },
  };

  const GridCraft = {
    Action: { new(spec) { return { ...spec, classes: spec.empty ? ['empty'] : (spec.classes || []) }; } },
    Icon: {
      forApplication(bundleId, isBundleID) { return { kind: 'image', bundleId, isBundleID }; },
      fromMacIcon(path) { return { kind: 'mac-icon', path }; },
      phosphor(name, weight) { return { kind: 'image', name, weight }; },
    },
    Grid: {
      new(mods, key, rows, title, config) {
        const grid = {
          mods, key, rows, title, config, modal: { bindings: [], bind(...args) { this.bindings.push(args); } },
          started: false, destroyed: false,
          start() { this.started = true; return this; },
          stop() { this.started = false; return this; },
          destroy() { this.destroyed = true; this.started = false; return this; },
        };
        grids.push(grid);
        return grid;
      },
    },
  };
  const gridConfig = {
    hotkeys: { hyper: ['cmd', 'shift', 'ctrl', 'alt'] },
    thaw: GRID_CONFIG.thaw,
    createGridConfig: () => ({ animationMs: 50 }),
  };
  return { hs, GridCraft, gridConfig, openedURLs, boundURLs, hotkeys, intervals, delays, grids, written };
}

function loadFactory() {
  const implementationPath = require.resolve('../grids/thaw.js');
  const registryPath = require.resolve('../modules/grids.js');
  delete require.cache[implementationPath];
  delete require.cache[registryPath];
  return require(registryPath).thawItems;
}

function deliverList(harness, requestURL, items, requestIdOverride) {
  const request = new URL(requestURL);
  const requestId = request.searchParams.get('requestId');
  const callbackURL = new URL(request.searchParams.get('callback'));
  const handler = harness.boundURLs.get(callbackURL.host);
  assert.equal(typeof handler, 'function');
  const response = {
    requestId: requestIdOverride || requestId,
    operation: 'list-items',
    status: 'success',
    data: { version: 1, items },
  };
  handler(callbackURL.host, {
    requestId: callbackURL.searchParams.get('requestId'),
    data: JSON.stringify(response),
  });
  return requestId;
}

test('Thaw launcher start binds guarded root and callback without querying Thaw', () => {
  const h = makeHarness();
  const controller = loadFactory()({ GridCraft: h.GridCraft, gridConfig: h.gridConfig, hs: h.hs });
  assert.equal(h.openedURLs.length, 0);
  controller.start();
  assert.equal(h.hotkeys.length, 1);
  assert.equal(h.hotkeys[0].key, "'");
  assert.equal(h.boundURLs.has('thaw-items'), true);
  assert.equal(h.intervals[0].seconds, 600);
  assert.equal(h.openedURLs.length, 0);
  assert.deepEqual(controller.getState(), {
    started: true, hasCache: false, itemCount: 0, fetchedAt: null,
    refreshInFlight: false, pageOpen: false,
  });
  controller.stop();
  assert.equal(h.hotkeys[0].destroyed, true);
  assert.equal(h.boundURLs.has('thaw-items'), false);
  assert.equal(h.intervals[0].stopped, true);
});

test('Thaw launcher refuses duplicate or macOS-unassignable Hyper+apostrophe before binding', () => {
  for (const reject of ['duplicate', 'unassignable']) {
    const h = makeHarness();
    if (reject === 'duplicate') {
      h.hs.hotkey.getHotkeys = () => [{ mods: h.gridConfig.hotkeys.hyper, key: "'" }];
    } else {
      h.hs.hotkey.assignable = () => false;
    }
    const controller = loadFactory()({ GridCraft: h.GridCraft, gridConfig: h.gridConfig, hs: h.hs });
    assert.throws(() => controller.start(), /already registered|unavailable at the macOS level/);
    assert.equal(h.hotkeys.length, 0);
    assert.equal(h.boundURLs.size, 0);
    assert.equal(h.intervals.length, 0);
  }
});

test('cold Hyper+apostrophe requests items once, caches them, and builds an icon grid on callback', () => {
  const h = makeHarness();
  const controller = loadFactory()({ GridCraft: h.GridCraft, gridConfig: h.gridConfig, hs: h.hs }).start();
  h.hotkeys[0].trigger();
  assert.equal(h.openedURLs.length, 1);
  assert.match(h.openedURLs[0], /^thaw:\/\/list-items\?/);
  assert.equal(h.grids.length, 0);

  deliverList(h, h.openedURLs[0], [
    { id: 'com.example.siri:Status-0', name: 'Siri', section: 'hidden', bundleId: 'com.example.siri' },
  ]);

  assert.equal(h.grids.length, 1);
  assert.equal(h.grids[0].title, 'Thaw');
  assert.equal(h.grids[0].started, true);
  const action = h.grids[0].rows.flat().find(candidate => candidate.key === '1');
  assert.equal(action.description, 'Siri');
  assert.deepEqual(action.icon, { kind: 'image', name: 'microphone', weight: 'bold' });
  assert.equal(h.written.get('thaw-menu-items-cache-v1').items[0].id, 'com.example.siri:Status-0');
  assert.equal(h.openedURLs.length, 1, 'list callback does not activate an item');
});

test('cached grid opens immediately and stale cache refreshes in the background', () => {
  const snapshot = {
    version: 1, fetchedAt: Date.now() - 601000,
    items: [{ id: 'example:dato', name: 'Dato', section: 'visible', bundleId: 'example.app' }],
  };
  const h = makeHarness(snapshot);
  const controller = loadFactory()({ GridCraft: h.GridCraft, gridConfig: h.gridConfig, hs: h.hs }).start();
  h.hotkeys[0].trigger();
  assert.equal(h.grids.length, 1, 'cached UI appears before the refresh callback');
  assert.equal(h.grids[0].rows.flat().find(action => action.key === 'a').description, 'Dato');
  assert.equal(h.openedURLs.length, 1);
  assert.match(h.openedURLs[0], /^thaw:\/\/list-items\?/);
});

test('a refresh received while the grid is open affects only the next opening', () => {
  const snapshot = {
    version: 1, fetchedAt: Date.now(),
    items: [{ id: 'item:old', name: 'Dato', section: 'visible' }],
  };
  const h = makeHarness(snapshot);
  const controller = loadFactory()({ GridCraft: h.GridCraft, gridConfig: h.gridConfig, hs: h.hs }).start();
  h.hotkeys[0].trigger();
  assert.equal(h.grids[0].rows.flat().find(action => action.key === 'a').description, 'Dato');
  controller.refresh();
  deliverList(h, h.openedURLs[0], [{ id: 'item:new', name: 'Bunch', section: 'hidden' }]);
  assert.equal(h.grids.length, 1, 'refresh does not rebuild or replace an open grid');
  h.grids[0].stop();
  h.hotkeys[0].trigger();
  assert.equal(h.grids.length, 2);
  assert.equal(h.grids[1].rows.flat().find(action => action.key === 'z').description, 'Bunch');
});

test('curated items keep their Ice key and activation uses the Thaw ID without a focus-stealing callback', () => {
  const h = makeHarness();
  const controller = loadFactory()({ GridCraft: h.GridCraft, gridConfig: h.gridConfig, hs: h.hs }).start();
  h.hotkeys[0].trigger();
  deliverList(h, h.openedURLs[0], [
    { id: 'item:with space/and?', name: 'Dato', section: 'alwaysHidden', bundleId: 'example.app' },
  ]);
  const itemAction = h.grids[0].rows.flat().find(action => action.key === 'a');
  assert.equal(itemAction.description, 'Dato');
  itemAction.handler();
  assert.equal(h.openedURLs.length, 2);
  const activation = new URL(h.openedURLs[1]);
  assert.equal(activation.hostname, 'activate-item');
  assert.equal(activation.searchParams.get('item-id'), 'item:with space/and?');
  assert.equal(activation.searchParams.has('callback'), false);
  assert.equal(activation.searchParams.has('requestId'), false);
  assert.equal(controller.getState().refreshInFlight, false);
});

test('grid shows only curated items and preserves their fixed triggers', () => {
  const h = makeHarness();
  loadFactory()({ GridCraft: h.GridCraft, gridConfig: h.gridConfig, hs: h.hs }).start();
  h.hotkeys[0].trigger();
  const items = [
    { id: 'thaw:bunch', name: 'Bunch', section: 'visible', bundleId: 'com.example.bunch' },
    { id: 'thaw:random', name: 'Random Utility', section: 'visible', bundleId: 'com.example.random' },
    { id: 'thaw:time-machine', name: 'Time Machine', section: 'hidden', bundleId: 'com.apple.TimeMachine' },
    { id: 'thaw:dato', name: 'Dato', section: 'visible', bundleId: 'com.example.dato' },
    { id: '85C27NK92C.com.flexibits.fantastical2.mac.helper:Fantastical', name: 'Fantastical Helper', section: 'visible', bundleId: 'com.flexibits.fantastical2.mac.helper' },
    { id: 'com.bjango.istatmenus-setapp.status:Combined', name: 'iStat Menus Menubar', section: 'hidden', bundleId: 'com.bjango.istatmenus-setapp.status' },
    { id: 'com.houdah.HoudahSpot-setapp.HoudahSpotHelper:Item-0', name: 'HoudahSpotHelper', section: 'hidden', bundleId: 'com.houdah.HoudahSpot-setapp.HoudahSpotHelper' },
    { id: 'thaw:devonthink-main-menu', name: 'DEVONthink', section: 'visible' },
    { id: 'com.devon-technologies.think.mcp-server:MCP Server', name: 'DEVONthink MCP', section: 'hidden', bundleId: 'com.devon-technologies.think.mcp-server' },
    { id: 'com.talonvoice.Talon:Talon', name: 'Talon', section: 'visible', bundleId: 'com.talonvoice.Talon' },
  ];
  deliverList(h, h.openedURLs[0], items);
  const actions = h.grids[0].rows.flat();
  assert.equal(actions.find(action => action.key === '2').description, 'TimeMachine Backup');
  assert.equal(actions.find(action => action.key === 'a').description, 'Dato');
  assert.equal(actions.find(action => action.key === 'd').description, 'DEVONthink');
  assert.deepEqual(actions.find(action => action.key === 'd').icon, { kind: 'mac-icon', path: '/Applications/DEVONthink.app' });
  assert.equal(actions.find(action => action.key === 'f').description, 'Fantastical');
  assert.equal(actions.find(action => action.key === 'i').description, 'iStats');
  assert.equal(actions.find(action => action.key === 'o').description, 'HoudahSpot');
  assert.equal(actions.find(action => action.key === 't').description, 'Talon');
  assert.deepEqual(actions.find(action => action.key === 't').icon, { kind: 'mac-icon', path: '/Applications/Talon.app' });
  assert.equal(actions.find(action => action.key === 'z').description, 'Bunch');
  assert.equal(actions.some(action => action.description === 'Random Utility'), false);
  assert.equal(actions.find(action => action.key === '2').handler !== undefined, true);
  assert.equal(actions.find(action => action.key === 'a').handler !== undefined, true);
  assert.equal(actions.find(action => action.key === 'd').handler !== undefined, true);
  assert.equal(actions.find(action => action.key === 't').handler !== undefined, true);
  assert.equal(actions.find(action => action.key === 'z').handler !== undefined, true);
  assert.equal(actions.find(action => action.key === '3').empty, true, 'legacy empty slots remain blank');
  assert.equal(actions.find(action => action.key === 'h').empty, true, 'a missing configured item stays blank instead of shifting another trigger');
  actions.find(action => action.key === 'd').handler();
  actions.find(action => action.key === 't').handler();
  assert.equal(new URL(h.openedURLs[1]).searchParams.get('item-id'), 'thaw:devonthink-main-menu');
  assert.equal(new URL(h.openedURLs[2]).searchParams.get('item-id'), 'com.talonvoice.Talon:Talon');
});

test('every configured menu slot keeps its fixed key and familiar label', () => {
  const h = makeHarness();
  loadFactory()({ GridCraft: h.GridCraft, gridConfig: h.gridConfig, hs: h.hs }).start();
  h.hotkeys[0].trigger();
  const configured = GRID_CONFIG.thaw.items.filter(item => !item.empty);
  deliverList(h, h.openedURLs[0], configured.map((item, index) => ({
    id: `thaw:legacy-${index}`, name: item.item, section: 'visible', bundleId: `com.example.item${index}`,
  })));
  const actions = h.grids[0].rows.flat().filter(action => typeof action.handler === 'function');
  assert.deepEqual(actions.map(({ key, description }) => ({ key, description })),
    configured.map(item => ({ key: item.key, description: item.name || item.item })));
});

test('DEVONthink MCP never fills the DEVONthink trigger', () => {
  const h = makeHarness();
  loadFactory()({ GridCraft: h.GridCraft, gridConfig: h.gridConfig, hs: h.hs }).start();
  h.hotkeys[0].trigger();
  deliverList(h, h.openedURLs[0], [
    { id: 'com.devon-technologies.think.mcp-server:MCP Server', name: 'DEVONthink MCP', section: 'hidden' },
  ]);
  const devonthink = h.grids[0].rows.flat().find(action => action.key === 'd');
  assert.equal(devonthink.empty, true);
});

test('ambiguous Thaw names are not randomly assigned to a configured trigger', () => {
  const h = makeHarness();
  loadFactory()({ GridCraft: h.GridCraft, gridConfig: h.gridConfig, hs: h.hs }).start();
  h.hotkeys[0].trigger();
  deliverList(h, h.openedURLs[0], [
    { id: 'thaw:dato-one', name: 'Dato', section: 'visible' },
    { id: 'thaw:dato-two', name: 'Dato', section: 'hidden' },
  ]);
  const dato = h.grids[0].rows.flat().find(action => action.key === 'a');
  assert.equal(dato.empty, true, 'duplicate display-name matches must be reviewed rather than choosing one');
});

test('an explicit Thaw ID can resolve a duplicate display name safely', () => {
  const h = makeHarness();
  h.gridConfig.thaw = {
    ...GRID_CONFIG.thaw,
    items: GRID_CONFIG.thaw.items.map(item => item.key === '1'
      ? { ...item, thawIds: ['com.apple.systemuiserver:Siri'] }
      : item),
  };
  loadFactory()({ GridCraft: h.GridCraft, gridConfig: h.gridConfig, hs: h.hs }).start();
  h.hotkeys[0].trigger();
  deliverList(h, h.openedURLs[0], [
    { id: 'com.apple.campo:Spotlight', name: 'Siri', section: 'visible' },
    { id: 'com.apple.systemuiserver:Siri', name: 'Siri', section: 'hidden' },
  ]);
  const siri = h.grids[0].rows.flat().find(action => action.key === '1');
  assert.equal(siri.description, 'Siri');
  siri.handler();
  assert.equal(new URL(h.openedURLs[1]).searchParams.get('item-id'), 'com.apple.systemuiserver:Siri');
});

test('mismatched callback payload is rejected; a later matching response fills the cache', () => {
  const h = makeHarness();
  const controller = loadFactory()({ GridCraft: h.GridCraft, gridConfig: h.gridConfig, hs: h.hs }).start();
  h.hotkeys[0].trigger();
  deliverList(h, h.openedURLs[0], [{ id: 'wrong:item', name: 'Wrong', section: 'visible' }], 'wrong-request-id');
  assert.equal(controller.getState().hasCache, false);
  assert.equal(controller.getState().refreshInFlight, true);
  deliverList(h, h.openedURLs[0], [{ id: 'good:item', name: 'Bunch', section: 'visible' }]);
  assert.equal(controller.getState().itemCount, 1);
  assert.equal(h.grids[0].rows.flat().find(action => action.key === 'z').description, 'Bunch');
});

test('a missing callback times out so the cold cache can be requested again', () => {
  const h = makeHarness();
  const controller = loadFactory()({ GridCraft: h.GridCraft, gridConfig: h.gridConfig, hs: h.hs }).start();
  h.hotkeys[0].trigger();
  assert.equal(controller.getState().refreshInFlight, true);
  h.delays.find(timer => timer.seconds === 20).callback();
  assert.equal(controller.getState().refreshInFlight, false);
  h.hotkeys[0].trigger();
  assert.equal(h.openedURLs.length, 2);
});
