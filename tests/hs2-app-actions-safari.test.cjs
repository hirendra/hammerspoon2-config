'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { create } = require('../modules/app-actions.js');

function makeHarness(getApp) {
  const effects = [];
  const grids = [];
  const GridCraft = {
    Action: { new(spec) { return { ...spec, classes: [] }; } },
    Icon: {
      phosphor(name, weight) { return { kind: 'phosphor', name, weight }; },
      fromMacIcon(path) { return { kind: 'image', path }; },
    },
    Grid: { new(mods, key, rows, title, config) {
      const grid = {
        mods, key, rows, title, config, destroyed: false, started: false,
        start() { this.started = true; effects.push('grid.start'); return this; },
        destroy() { this.destroyed = true; effects.push('grid.destroy'); return this; },
      };
      grids.push(grid);
      return grid;
    } },
  };
  const hs = {
    application: { frontmost: getApp },
    eventtap: { keyStroke: (...args) => effects.push(['keyStroke', ...args]) },
    timer: { doAfter: (...args) => effects.push(['timer', ...args]) },
  };
  const gridConfig = {
    hotkeys: { super: ['ctrl', 'cmd', 'alt'] },
    createGridConfig: () => ({ animationMs: 50 }),
  };
  const usageTracker = { record: (...args) => effects.push(['usage', ...args]) };
  const actions = create({ hs, usageTracker, adapters: {}, gridConfig, GridCraft });
  return { actions, effects, grids, hs };
}

test('Super+A opens a GridCraft Safari actions grid directly without chooser or child effects', () => {
  const app = { title: undefined, name: 'Safari', bundlePath: '/Applications/Safari.app', activate() { throw new Error('child action must not run'); } };
  const h = makeHarness(() => app);

  const grid = h.actions.show();
  assert.equal(grid, h.grids[0]);
  assert.equal(grid.title, 'Safari Actions');
  assert.equal(grid.started, true);
  assert.deepEqual(grid.mods, []);
  assert.equal(grid.key, null);
  assert.deepEqual(grid.rows.map(row => row.length), [3, 3, 2]);
  assert.deepEqual(grid.rows.flat().map(action => action.description), [
    'Open in Chrome', 'Save to Instapaper', 'Bookmark to Pinboard',
    'Bookmark to DEVONthink', 'Clip to Obsidian', 'Reader View', 'Save to PDF', 'Add to Things',
  ]);
  assert.ok(grid.rows.flat().every(action => typeof action.handler === 'function'));
  assert.deepEqual(h.effects, ['grid.start']);
});

test('documented application title is preferred and a new app grid replaces the prior one', () => {
  let app = { title: 'Safari', name: 'Different Name', activate() { throw new Error('child action must not run'); } };
  const h = makeHarness(() => app);
  const first = h.actions.show();
  assert.equal(first.title, 'Safari Actions');

  app = { title: 'Google Chrome', name: 'Safari', bundlePath: '/Applications/Google Chrome.app', activate() { throw new Error('child action must not run'); } };
  const second = h.actions.show();
  assert.equal(first.destroyed, true);
  assert.equal(second.title, 'Google Chrome Actions');
  assert.equal(second.rows.flat().length, 8);
  assert.deepEqual(h.effects, ['grid.start', 'grid.destroy', 'grid.start']);
});

function runSafariAction(key, app) {
  const h = makeHarness(() => app);
  const grid = h.actions.show();
  grid.rows.flat().find(action => action.key === key).handler();
  // Run any timers the action scheduled.
  for (const effect of h.effects.slice()) if (Array.isArray(effect) && effect[0] === 'timer') effect[2]();
  return h.effects;
}

test('Reader View sends Safari its Cmd+Shift+R shortcut', () => {
  const app = { name: 'Safari', activate: () => true };
  const effects = runSafariAction('r', app);
  assert.ok(effects.some(e => Array.isArray(e) && e[0] === 'keyStroke' && e[1].join() === 'cmd,shift' && e[2] === 'r'));
});

test('Save to PDF clicks File › Export as PDF…, and says so when Safari greys it out', () => {
  const clicked = [];
  const app = { name: 'Safari', activate: () => true, selectMenuItemByPath: path => { clicked.push(path); return true; } };
  runSafariAction('s', app);
  assert.deepEqual(clicked, [['File', 'Export as PDF…']]);

  const unavailable = [];
  const greyed = { name: 'Safari', activate: () => true, selectMenuItemByPath: () => false };
  const h = makeHarness(() => greyed);
  const grid = h.actions.show();
  const original = console.warn;
  console.warn = (...args) => unavailable.push(args.join(' '));
  try {
    grid.rows.flat().find(action => action.key === 's').handler();
    for (const effect of h.effects.slice()) if (Array.isArray(effect) && effect[0] === 'timer') effect[2]();
  } finally { console.warn = original; }
  assert.ok(unavailable.some(m => m.includes('File › Export as PDF… is not available here')), unavailable.join('\n'));
});

test('Instapaper, Pinboard and DEVONthink cards click those Safari toolbar buttons by name', () => {
  const cards = Object.fromEntries(require('../modules/app-actions.js').registry.Safari.map(([key, , kind, target]) => [key, [kind, target]]));
  assert.deepEqual(cards.i, ['toolbar', 'Instapaper']);
  assert.deepEqual(cards.p, ['toolbar', 'Add to Pinboard']);
  assert.deepEqual(cards.d, ['toolbar', 'Clip to DEVONthink']);
  assert.deepEqual(cards.o, ['toolbar', 'Obsidian Web Clipper']);
});

test('Chrome\'s Obsidian card clicks the Obsidian Web Clipper extension button', () => {
  const chrome = require('../modules/app-actions.js').registry['Google Chrome'];
  assert.deepEqual(chrome.find(([key]) => key === 'o').slice(2), ['toolbar', 'Obsidian Web Clipper']);
});

// Open in Chrome (Safari, c) and Open in Safari (Chrome, s) read the front tab's
// address and open it in the other browser directly, with no Keyboard Maestro macro.
async function openIn(appName, key, { url = 'https://example.com/page', opens = true } = {}) {
  const scripts = [];
  const opened = [];
  const warnings = [];
  const hs = {
    application: { frontmost: () => ({ name: appName, activate: () => true }) },
    eventtap: { keyStroke() {} },
    timer: { doAfter() {} },
    osascript: { applescript: script => { scripts.push(script); return Promise.resolve({ success: true, result: `${url}\n` }); } },
    urlevent: {
      openURL: () => { throw new Error('openURL would go through the link router or Keyboard Maestro'); },
      openURLWithBundle: (u, bundle) => { opened.push([u, bundle]); return opens; },
    },
  };
  const GridCraft = { Action: { new: spec => spec }, Icon: { phosphor: () => ({}) },
    Grid: { new: (m, k, rows) => ({ rows, start() { return this; }, destroy() {} }) } };
  const gridConfig = { hotkeys: { super: ['ctrl', 'cmd', 'alt'] }, createGridConfig: () => ({}) };
  const actions = create({ hs, usageTracker: { record() {} }, adapters: {}, gridConfig, GridCraft, onUnavailable: m => { warnings.push(m); return false; } });
  const result = await actions.show().rows.flat().find(a => a.key === key).handler();
  return { scripts, opened, warnings, result };
}

test('Safari c opens the front tab in Chrome, without a Keyboard Maestro macro', async () => {
  const r = await openIn('Safari', 'c');
  assert.deepEqual(r.scripts, ['tell application "Safari" to return URL of current tab of front window']);
  assert.deepEqual(r.opened, [['https://example.com/page', 'com.google.Chrome']]);
});

test('Chrome s opens the front tab in Safari, even a Google address', async () => {
  const r = await openIn('Google Chrome', 's', { url: 'https://docs.google.com/d/1' });
  assert.deepEqual(r.scripts, ['tell application "Google Chrome" to return URL of active tab of front window']);
  assert.deepEqual(r.opened, [['https://docs.google.com/d/1', 'com.apple.Safari']]);
});

test('a tab with no web address opens nothing and says so', async () => {
  const r = await openIn('Safari', 'c', { url: 'favorites://' });
  assert.deepEqual(r.opened, []);
  assert.match(r.warnings[0], /no web address/);
});

test('the open-in actions no longer use Keyboard Maestro', () => {
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'modules', 'app-actions.js'), 'utf8');
  assert.doesNotMatch(source, /Open%20current%20url/);
});
