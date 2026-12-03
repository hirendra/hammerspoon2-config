'use strict';

// The live smoke test (`npm run smoke`): its pass/fail rules, the probe it sends to
// Hammerspoon 2, and the load report init.js keeps for it. The probe itself only
// means anything against the real app; these tests pin the parts that do not.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PROBE, CAUSE_PROBE, probe, evaluate, CONTROLLER_CHECKS } = require('../scripts/smoke.cjs');
const loadReport = require('../modules/load-report.js');

const ROOT = path.join(__dirname, '..');

function healthy() {
  const controllers = {};
  for (const name of Object.keys(CONTROLLER_CHECKS)) {
    controllers[name] = { active: true, started: true, isRunning: true };
  }
  return {
    app: { version: '0.0.17', build: '1297' },
    load: { startedAt: '2026-11-16T21:00:00.000Z', finishedAt: '2026-11-16T21:00:00.400Z', warnings: [], errors: [] },
    startupLogo: { shown: true, error: null },
    spoons: { Coffee: true, GridCraft: true },
    controllers,
    hotkeys: ['alt+s', 'f19'],
  };
}

test('a healthy load passes', () => {
  assert.deepEqual(evaluate(healthy(), ['alt+s', 'f19']), { failures: [], notes: [] });
});

test('a load that stopped partway fails, naming what is missing', () => {
  const report = healthy();
  report.load.finishedAt = null;
  report.spoons = { GridCraft: false };
  report.controllers = {};
  report.hotkeys = [];
  report.startupLogo = null;
  const { failures } = evaluate(report, ['alt+s', 'f19']);
  assert.match(failures[0], /did not reach its last line/);
  assert.ok(failures.some(f => /^missing \(25\): hotkeyCheatsheet, markdownMode, /.test(f)), 'controllers are grouped on one line');
  assert.ok(failures.includes('hotkeys missing (2): alt+s  f19'), 'hotkeys are grouped on one line');
  assert.ok(failures.some(f => /startup logo did not show/.test(f)));
});

test('errors and unexpected warnings during load fail; expected warnings are only noted', () => {
  const report = healthy();
  report.load.errors = ['[Firewall] reconciliation failed: boom'];
  report.load.warnings = ['Hammerspoon 2 KSheet remains inactive: Alt+S is unavailable', 'known noise'];
  const { failures, notes } = evaluate(report, ['alt+s', 'f19'], { expectedWarnings: ['known noise'] });
  assert.deepEqual(failures, [
    'error during load: [Firewall] reconciliation failed: boom',
    'warning during load: Hammerspoon 2 KSheet remains inactive: Alt+S is unavailable',
  ]);
  assert.deepEqual(notes, ['expected warning: known noise']);
});

test('a controller that exists but is not running fails', () => {
  const report = healthy();
  report.controllers.wifiTransitionWatcher = { isRunning: false };
  report.controllers.thawGrid = { error: 'boom' };
  const { failures } = evaluate(report, ['alt+s', 'f19']);
  assert.deepEqual(failures, [
    'thawGrid.getState() threw: boom',
    'wifiTransitionWatcher is not running: {"isRunning":false}',
  ]);
});

test('a hotkey not in the snapshot is noted, not failed', () => {
  const report = healthy();
  report.hotkeys.push('cmd+ctrl+alt+shift+q');
  const { failures, notes } = evaluate(report, ['alt+s', 'f19']);
  assert.deepEqual(failures, []);
  assert.match(notes[0], /cmd\+ctrl\+alt\+shift\+q .*--update/);
});

test('the probes are single lines, because hs2 evaluates its input line by line', () => {
  for (const source of [PROBE, CAUSE_PROBE]) {
    assert.doesNotMatch(source, /\n/);
    assert.doesNotMatch(source, /(^|[^:])\/\//, 'a // comment would swallow the rest of the line');
  }
});

test('the probe reports state, Spoons and normalised hotkeys from the runtime', () => {
  const saved = { ...globalThis };
  try {
    Object.assign(globalThis, {
      hs: {
        appinfo: { version: '0.0.17', build: '1297' },
        hotkey: { getHotkeys: () => [
          { mods: ['shift', 'alt', 'cmd', 'ctrl'], key: 'A', enabled: true },
          { mods: [], key: 'F19', enabled: true },
          { mods: ['alt'], key: 's', enabled: false },
        ] },
      },
      configLoad: { startedAt: 'a', finishedAt: 'b', warnings: [], errors: [] },
      startupLogo: { shown: true },
      loadedSpoons: { Coffee: {}, KSheet: null },
      GridCraft: {},
      hyperTapHelp: { getState: () => ({ active: true }) },
      wifiTransitionWatcher: { isRunning: true },
      thawGrid: { getState: () => { throw new Error('boom'); } },
      helpCheatsheet: { start() {} },
    });
    const report = JSON.parse(probe());
    assert.deepEqual(report.hotkeys, ['cmd+ctrl+alt+shift+a', 'f19'], 'disabled hotkeys are left out');
    assert.deepEqual(report.spoons, { Coffee: true, KSheet: false, GridCraft: true });
    assert.deepEqual(report.controllers.hyperTapHelp, { active: true });
    assert.deepEqual(report.controllers.wifiTransitionWatcher, { isRunning: true });
    assert.deepEqual(report.controllers.helpCheatsheet, {});
    assert.match(report.controllers.thawGrid.error, /boom/);
    assert.equal(report.controllers.musicGrid, null);
  } finally {
    for (const key of Object.keys(globalThis)) if (!(key in saved)) delete globalThis[key];
  }
});

test('the load report records warnings and errors while loading, then restores the console', () => {
  const seen = [];
  const fakeConsole = { warn: (...a) => seen.push(['warn', ...a]), error: (...a) => seen.push(['error', ...a]) };
  const originalWarn = fakeConsole.warn;
  const { report, finish } = loadReport.begin({ console: fakeConsole, now: () => new Date('2026-11-16T21:00:00Z') });
  assert.equal(globalThis.configLoad, report);
  fakeConsole.warn('Grid', 'remains inactive');
  fakeConsole.error(new Error('boom'));
  assert.deepEqual(report.warnings, ['Grid remains inactive']);
  assert.deepEqual(report.errors, ['boom']);
  assert.equal(seen.length, 2, 'messages still reach the real console');
  assert.equal(report.finishedAt, null);
  finish();
  assert.equal(report.finishedAt, '2026-11-16T21:00:00.000Z');
  assert.equal(fakeConsole.warn, originalWarn);
  fakeConsole.warn('after load');
  assert.equal(report.warnings.length, 1, 'nothing is recorded after the load');
  delete globalThis.configLoad;
});

test('init.js begins the load report before anything else and finishes it on its last line', () => {
  const source = fs.readFileSync(path.join(ROOT, 'init.js'), 'utf8');
  const begin = source.indexOf('const configLoadReport = require("./modules/load-report.js").begin();');
  assert.ok(begin > 0 && begin < source.indexOf('hs.ipc.start()'), 'begin() runs before IPC and everything after it');
  assert.ok(source.trimEnd().endsWith('configLoadReport.finish();'), 'finish() is the last statement');
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts.smoke, 'node scripts/smoke.cjs');
  const snapshot = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts', 'smoke-hotkeys.json'), 'utf8'));
  assert.ok(snapshot.includes('alt+s') && snapshot.includes('f19'), 'the committed hotkey snapshot is populated');
});

test('relaunch waits for hotkeys bound after an await, not just for finishedAt', () => {
  const { settled } = require('../scripts/smoke.cjs');
  const expected = ['cmd+ctrl+alt+shift+\\', 'cmd+ctrl+alt+shift+a', 'cmd+ctrl+alt+shift+j'];
  const finished = { startedAt: '2026-11-18T00:00:00Z', finishedAt: '2026-11-18T00:00:01Z' };
  assert.equal(settled({ load: { startedAt: finished.startedAt }, hotkeys: expected }, expected), false,
    'not settled before init.js finishes');
  assert.equal(settled({ load: finished, hotkeys: ['cmd+ctrl+alt+shift+j'] }, expected), false,
    'finished but Folders and Actions not yet bound');
  assert.equal(settled({ load: finished, hotkeys: [...expected, 'extra'] }, expected), true);
  assert.equal(settled(null, expected), false);
});
