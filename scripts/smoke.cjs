#!/usr/bin/env node
'use strict';

// Smoke test against the running Hammerspoon 2 app.
//
//   npm run smoke                  probe the running app
//   npm run smoke -- --relaunch    quit and reopen Hammerspoon 2 first, then probe
//   npm run smoke -- --update      rewrite the hotkey snapshot from the running app
//
// `npm test` runs against mocked `hs` objects, so it cannot see a failure only the
// real runtime produces: an API that was renamed (hs.loadSpoon in 0.0.17), a Spoon
// name that does not resolve, a chord macOS refuses. This asks the live app, over
// the `hs2` CLI, whether the config actually loaded:
//
//   * init.js reached its last line (modules/load-report.js), with no errors or
//     unexpected warnings logged on the way;
//   * every Spoon loaded, every controller that should be running is running;
//   * every hotkey in scripts/smoke-hotkeys.json is registered.
//
// Exit status: 0 pass, 1 a check failed, 2 the app could not be reached.

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const SNAPSHOT = path.join(__dirname, 'smoke-hotkeys.json');

// Warnings logged during a healthy load. Anything else fails the smoke test.
const EXPECTED_WARNINGS = [];

// Runs inside Hammerspoon 2. Sent as one line (hs2 evaluates line by line), so no
// `//` comments in here.
function probe() {
  const g = globalThis;
  const order = ['cmd', 'ctrl', 'alt', 'shift'];
  const chord = h => [...(h.mods || []).map(m => String(m).toLowerCase())]
    .sort((a, b) => order.indexOf(a) - order.indexOf(b)).concat(String(h.key).toLowerCase()).join('+');
  const state = name => {
    const v = g[name];
    if (!v) return null;
    try {
      if (typeof v.getState === 'function') return v.getState();
      if ('isRunning' in v) return { isRunning: v.isRunning };
      return {};
    } catch (e) { return { error: String(e) }; }
  };
  const names = ['hotkeyCheatsheet', 'markdownMode', 'appLauncherController', 'caffeinateSpoon', 'superActionsController',
    'windowManagementController', 'windowScreenTransferController', 'hyperTapHelp', 'thawGrid',
    'wifiTransitionWatcher', 'tailscaleDNSWatcher', 'gridTileController', 'extraAppsGrid', 'actionsGrid',
    'systemTogglesGrid', 'layoutsGrid', 'musicGrid', 'helpCheatsheet', 'jumpGrid',
    'notesGrid', 'resizeGrid', 'foldersGrid', 'audioGrid', 'browserRouter', 'clipboardHistory', 'browserTabs', 'keyDisplay'];
  const controllers = {};
  for (const n of names) controllers[n] = state(n);
  const spoons = {};
  for (const [n, v] of Object.entries(g.loadedSpoons || {})) spoons[n] = !!v;
  spoons.GridCraft = !!g.GridCraft;
  return JSON.stringify({
    app: { version: hs.appinfo.version, build: hs.appinfo.build },
    load: g.configLoad || null,
    startupLogo: g.startupLogo || null,
    spoons,
    controllers,
    hotkeys: hs.hotkey.getHotkeys().filter(h => h.enabled !== false).map(chord).sort(),
  });
}

const PROBE = `(${probe.toString()})()`.replace(/\s*\n\s*/g, ' ');

// Only sent when init.js did not finish. Re-requiring it reruns the load up to the
// same exception and returns it (require() drops a module that threw from its
// cache). This is the probe CLAUDE.md documents; it is safe here because the config
// is already broken at that point, so nothing is half-running that a rerun could
// double up beyond what its own guards refuse.
const CAUSE_PROBE = '(() => { try { require("./init.js"); return JSON.stringify({ cause: null }); } '
  + 'catch (e) { return JSON.stringify({ cause: String(e), stack: String(e && e.stack || "") }); } })()';

// What must be true of each controller. `true` means "exists".
const CONTROLLER_CHECKS = {
  hotkeyCheatsheet: s => s.active === true,
  markdownMode: s => s.active === true,
  browserRouter: s => s.active === true,
  clipboardHistory: s => s.active === true,
  keyDisplay: s => s.active === true,
  appLauncherController: s => s.active === true,
  caffeinateSpoon: s => s.started === true,
  superActionsController: s => s.active === true,
  windowManagementController: s => s.active === true,
  windowScreenTransferController: s => s.active === true,
  hyperTapHelp: s => s.active === true,
  thawGrid: s => s.started === true,
  wifiTransitionWatcher: s => s.isRunning === true,
  tailscaleDNSWatcher: s => s.isRunning === true,
  gridTileController: true,
  extraAppsGrid: true,
  actionsGrid: true,
  systemTogglesGrid: true,
  layoutsGrid: true,
  musicGrid: true,
  helpCheatsheet: true,
  jumpGrid: true,
  notesGrid: true,
  resizeGrid: true,
  foldersGrid: true,
  audioGrid: true,
};

/**
 * Turns a probe report into pass/fail results. Pure, so it is unit-tested.
 * @returns {{failures: string[], notes: string[]}}
 */
function evaluate(report, expectedHotkeys, { expectedWarnings = EXPECTED_WARNINGS } = {}) {
  const failures = [];
  const notes = [];
  const load = report.load;
  if (!load) failures.push('init.js did not record a load (modules/load-report.js never ran)');
  else {
    if (!load.finishedAt) failures.push('init.js did not reach its last line: it threw partway through the load');
    for (const message of load.errors || []) failures.push(`error during load: ${message}`);
    for (const message of load.warnings || []) {
      if (expectedWarnings.some(allowed => message.includes(allowed))) notes.push(`expected warning: ${message}`);
      else failures.push(`warning during load: ${message}`);
    }
  }
  for (const [name, loaded] of Object.entries(report.spoons || {})) {
    if (!loaded) failures.push(`Spoon ${name} did not load`);
  }
  if (!report.spoons || !report.spoons.GridCraft) failures.push('GridCraft did not load');
  const missingControllers = [];
  for (const [name, check] of Object.entries(CONTROLLER_CHECKS)) {
    const state = report.controllers && report.controllers[name];
    if (!state) missingControllers.push(name);
    else if (state.error) failures.push(`${name}.getState() threw: ${state.error}`);
    else if (check !== true && !check(state)) failures.push(`${name} is not running: ${JSON.stringify(state)}`);
  }
  if (missingControllers.length) failures.push(`missing (${missingControllers.length}): ${missingControllers.join(', ')}`);
  if (!report.startupLogo || !report.startupLogo.shown) {
    failures.push(`startup logo did not show${report.startupLogo && report.startupLogo.error ? `: ${report.startupLogo.error}` : ''}`);
  }
  const live = new Set(report.hotkeys || []);
  const expected = new Set(expectedHotkeys);
  const missingHotkeys = [...expected].filter(hotkey => !live.has(hotkey));
  if (missingHotkeys.length) failures.push(`hotkeys missing (${missingHotkeys.length}): ${missingHotkeys.join('  ')}`);
  for (const hotkey of live) if (!expected.has(hotkey)) notes.push(`hotkey not in the snapshot: ${hotkey} (npm run smoke -- --update to accept)`);
  return { failures, notes };
}

function runProbe(source = PROBE) {
  const result = spawnSync('hs2', ['--no-prompt'], { input: `${source}\n`, encoding: 'utf8', timeout: 15000 });
  if (result.error) return { unreachable: `could not run hs2: ${result.error.message}` };
  const out = (result.stdout || '').trim();
  if (result.status === 1) return { unreachable: (result.stderr || out || 'hs2 could not reach Hammerspoon 2').trim() };
  try {
    return { report: JSON.parse(out.split('\n').pop()) };
  } catch (_) {
    return { unreachable: `unexpected reply from hs2: ${out.slice(0, 300) || result.stderr}` };
  }
}

function sleep(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }

// init.js reaching its last line is not the end of startup: some grids bind after
// an await (Folders waits on a zoxide query, the Actions grid on its own setup), so
// right after a relaunch Hyper+backslash and Hyper+A can still be absent. Settled means the
// load finished and every snapshot hotkey is live.
function settled(report, expectedHotkeys) {
  if (!report || !report.load || !report.load.finishedAt) return false;
  const live = new Set(report.hotkeys || []);
  return expectedHotkeys.every(hotkey => live.has(hotkey));
}

function relaunch(expectedHotkeys = []) {
  spawnSync('osascript', ['-e', 'quit app "Hammerspoon 2"']);
  for (let i = 0; i < 40 && spawnSync('pgrep', ['-x', 'Hammerspoon 2']).status === 0; i += 1) sleep(250);
  for (let i = 0; i < 10; i += 1) {
    if (spawnSync('open', ['-a', 'Hammerspoon 2']).status === 0) break;
    sleep(1000);
  }
  // Wait for init.js to finish (finishedAt) and then up to 10 s more for hotkeys
  // bound after an await; give up after 45 s overall and report what is missing.
  const deadline = Date.now() + 45000;
  let finishedBy = null;
  let last = null;
  while (Date.now() < deadline) {
    sleep(1000);
    last = runProbe();
    if (!last.report) continue;
    if (settled(last.report, expectedHotkeys)) return last;
    if (last.report.load && last.report.load.finishedAt) {
      finishedBy = finishedBy || Date.now();
      if (Date.now() - finishedBy >= 10000) return last;
    }
  }
  return last || { unreachable: 'Hammerspoon 2 did not come back within 45 s' };
}

function main(argv) {
  const relaunchFirst = argv.includes('--relaunch');
  const update = argv.includes('--update');
  const snapshot = fs.existsSync(SNAPSHOT) ? JSON.parse(fs.readFileSync(SNAPSHOT, 'utf8')) : [];
  const result = relaunchFirst ? relaunch(update ? [] : snapshot) : runProbe();
  if (result.unreachable) {
    console.error(`✗ Hammerspoon 2 unreachable: ${result.unreachable}`);
    console.error('  Is the app running, and does init.js call hs.ipc.start() before anything can throw?');
    return 2;
  }
  const { report } = result;
  if (update) {
    fs.writeFileSync(SNAPSHOT, `${JSON.stringify(report.hotkeys, null, 2)}\n`);
    console.log(`Wrote ${report.hotkeys.length} hotkeys to ${path.relative(process.cwd(), SNAPSHOT)}`);
  }
  const expected = JSON.parse(fs.readFileSync(SNAPSHOT, 'utf8'));
  const { failures, notes } = evaluate(report, expected);
  const loadTime = report.load && report.load.finishedAt
    ? `${new Date(report.load.finishedAt) - new Date(report.load.startedAt)} ms` : 'unfinished';
  console.log(`Hammerspoon 2 ${report.app.version} (${report.app.build}) · load ${loadTime} · `
    + `${report.hotkeys.length} hotkeys · ${Object.keys(report.spoons).length} Spoons`);
  for (const note of notes) console.log(`  ! ${note}`);
  for (const failure of failures) console.log(`  ✗ ${failure}`);
  if (report.load && !report.load.finishedAt) {
    const cause = runProbe(CAUSE_PROBE).report;
    if (cause && cause.cause) {
      console.log(`  ✗ cause: ${cause.cause}`);
      const where = (cause.stack.split('\n').find(line => /Hammerspoon2\/|hammerspoon2\//.test(line)) || '').trim();
      if (where) console.log(`    at ${where}`);
    }
  }
  console.log(failures.length ? `✗ smoke test failed (${failures.length})` : '✓ smoke test passed');
  return failures.length ? 1 : 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { PROBE, CAUSE_PROBE, probe, evaluate, settled, CONTROLLER_CHECKS, EXPECTED_WARNINGS };
