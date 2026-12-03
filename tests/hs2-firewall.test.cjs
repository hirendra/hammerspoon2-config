'use strict';

// Firewall reconciliation on Wi-Fi transitions, matching v1 modules/firewall.lua:
// away from home/work the application firewall is turned on (and remembered as
// turned on by Hammerspoon); back at home/work it is turned off only if Hammerspoon
// turned it on. A firewall the user enabled is never touched.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const FIREWALL = '/usr/libexec/ApplicationFirewall/socketfilterfw';
const OWNED_KEY = 'firewall.enabledByHammerspoon';

function harness({ ssid = 'cafe', firewallOn = false, owned = false, authorise = true, stateOutput, holdPrompt = false } = {}) {
  const state = { firewallOn, store: owned ? { [OWNED_KEY]: true } : {}, scripts: [], reads: 0, notes: [] };
  globalThis.hs = {
    wifi: { currentNetwork: () => ssid, interfaces: () => ['en0'] },
    network: { addresses: () => [] },
    userdefaults: {
      get: key => state.store[key],
      set: (key, value) => { state.store[key] = value; },
      clear: key => { delete state.store[key]; },
    },
    notify: { show: (title, message) => state.notes.push(message) },
    task: {
      runAsync: (exe, args) => {
        if (exe === '/usr/bin/osascript') {
          // The change: osascript as a child process, so macOS can show the password dialog.
          assert.equal(args[0], '-e');
          const script = args[1];
          state.scripts.push(script);
          if (!authorise) return Promise.resolve({ exitCode: 1, stdout: '', stderr: '0:85: execution error: User canceled. (-128)\n' });
          const finish = () => { state.firewallOn = /--setglobalstate on/.test(script); return { exitCode: 0, stdout: '', stderr: '' }; };
          // holdPrompt leaves the password dialog open until the test answers it.
          if (holdPrompt) return new Promise(resolve => { state.answerPrompt = () => resolve(finish()); });
          return Promise.resolve(finish());
        }
        assert.equal(exe, FIREWALL);
        assert.deepEqual(args, ['--getglobalstate']);
        state.reads += 1;
        const stdout = stateOutput ?? `Firewall is ${state.firewallOn ? 'enabled' : 'disabled'}. (State = ${state.firewallOn ? 1 : 0})\n`;
        return Promise.resolve({ exitCode: state.firewallOn ? 0 : 1, stdout, stderr: '' });
      },
    },
    // hs.osascript cannot show the admin dialog in Hammerspoon 2; it must not be used.
    osascript: { applescript: () => { throw new Error('hs.osascript cannot prompt for the admin password'); } },
  };
  for (const m of ['system', 'location', 'vpn', 'firewall']) delete require.cache[require.resolve(`../modules/${m}.js`)];
  const system = require('../modules/system.js');
  return { system, state };
}

const adminScript = onOff =>
  `do shell script "${FIREWALL} --setglobalstate ${onOff}" with administrator privileges`;

test('away from home/work with the firewall off: turns it on and records ownership', async () => {
  const { system, state } = harness({ ssid: 'cafe' });
  assert.equal(await system.reconcileFirewall(), 'other');
  assert.deepEqual(state.scripts, [adminScript('on')]);
  assert.equal(state.firewallOn, true);
  assert.equal(state.store[OWNED_KEY], true);
  assert.deepEqual(state.notes, ['Firewall enabled outside home/work']);
});

test('no Wi-Fi and no address counts as away, as in v1', async () => {
  const { system, state } = harness({ ssid: null });
  assert.equal(await system.reconcileFirewall(), 'unknown');
  assert.deepEqual(state.scripts, [adminScript('on')]);
});

test('back home with a firewall Hammerspoon enabled: turns it off and clears ownership', async () => {
  const { system, state } = harness({ ssid: 'HomeNet', firewallOn: true, owned: true });
  assert.equal(await system.reconcileFirewall(), 'home');
  assert.deepEqual(state.scripts, [adminScript('off')]);
  assert.equal(state.firewallOn, false);
  assert.equal(state.store[OWNED_KEY], false);
  assert.deepEqual(state.notes, ['Firewall disabled at home/work']);
});

test('at work with a firewall the user enabled: leaves it on', async () => {
  const { system, state } = harness({ ssid: 'OfficeNet', firewallOn: true });
  await system.reconcileFirewall();
  assert.deepEqual(state.scripts, []);
  assert.equal(state.firewallOn, true);
});

test('away with the firewall already on: no prompt and no ownership claim', async () => {
  const { system, state } = harness({ ssid: 'cafe', firewallOn: true });
  await system.reconcileFirewall();
  assert.deepEqual(state.scripts, []);
  assert.equal(state.store[OWNED_KEY], undefined);
});

test('a cancelled admin prompt changes nothing and says so', async () => {
  const { system, state } = harness({ ssid: 'cafe', authorise: false });
  await system.reconcileFirewall();
  assert.equal(state.firewallOn, false);
  assert.equal(state.store[OWNED_KEY], undefined);
  assert.deepEqual(state.notes, ["Firewall unchanged: the password prompt was cancelled"]);
});

test('an unreadable firewall state changes nothing', async () => {
  const { system, state } = harness({ ssid: 'cafe', stateOutput: 'something unexpected' });
  await system.reconcileFirewall();
  assert.deepEqual(state.scripts, []);
  assert.match(state.notes[0], /could not read the firewall state/i);
});

test('transitions during an open password prompt queue one pass instead of stacking prompts', async () => {
  const { system, state } = harness({ ssid: 'cafe', holdPrompt: true });
  const tick = () => new Promise(resolve => setImmediate(resolve));
  const first = system.reconcileFirewall();
  await tick();
  assert.deepEqual(state.scripts, [adminScript('on')], 'the first pass is waiting on the password prompt');
  const second = system.reconcileFirewall();
  const third = system.reconcileFirewall();
  assert.equal(second, third, 'transitions while a pass runs share one queued pass');
  await tick();
  assert.equal(state.scripts.length, 1, 'no second prompt while the first is open');
  state.answerPrompt();
  await Promise.all([first, second, third]);
  assert.deepEqual(state.scripts, [adminScript('on')], 'the queued pass sees the firewall already on');
  assert.equal(state.reads, 2);
});

test('a pass that throws does not block later passes', async () => {
  const { system, state } = harness({ ssid: 'cafe' });
  const set = globalThis.hs.userdefaults.set;
  globalThis.hs.userdefaults.set = () => { throw new Error('defaults unavailable'); };
  await assert.rejects(system.reconcileFirewall());
  globalThis.hs.userdefaults.set = set;
  state.firewallOn = false;
  assert.equal(await system.reconcileFirewall(), 'other');
  assert.equal(state.store[OWNED_KEY], true);
});

test('init.js starts the Wi-Fi watcher with firewall reconciliation and runs it once at load', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'init.js'), 'utf8');
  assert.match(source, /globalThis\.wifiTransitionWatcher = globalThis\.createWifiTransitionWatcher\(\s*\(\) => globalThis\.firewallReconcile\(\)\);/);
  assert.match(source, /globalThis\.wifiTransitionWatcher\.start\(\);\s*globalThis\.firewallReconcile\(\);/);
});

test('the WiFiTransitions manifest no longer says firewall changes stay manual', () => {
  const manifest = JSON.parse(fs.readFileSync(
    path.join(__dirname, '..', 'Spoons', 'WiFiTransitions.spoon2', 'spoon.json'), 'utf8'));
  assert.equal(manifest.name, 'WiFiTransitions');
  assert.doesNotMatch(manifest.description, /manual/i);
  assert.match(manifest.description, /caller decides/);
});
