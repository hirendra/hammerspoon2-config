'use strict';

// Export contracts for the utility Spoons, and proof that loading one is inert.
//
// "Inert" is the property that matters at config load: `hs.spoons.load()` runs a
// Spoon's init() automatically, so a Spoon that claimed a chord or registered a
// watcher from init() would do so before init.js got a chance to apply the
// migration's Hammerspoon-1-absence guards. Every Spoon here is handed a throwing
// `hs` stub, so any attempt to touch the host at load or init() fails the test.

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const SPOONS_DIR = path.join(__dirname, '..', 'Spoons');
const loadSpoon = name => require(path.join(SPOONS_DIR, `${name}.spoon2`, 'init.js'));

// Any property access on this object throws, so it detects host use rather than
// quietly absorbing it the way a plain `{}` would.
function hostileHs(label) {
  return new Proxy({}, {
    get(_target, property) {
      throw new Error(`${label}: touched hs.${String(property)} during load/init()`);
    },
  });
}

const EXPECTED = {
  GridTile: ['init', 'start', 'stop', 'createController'],
  WiFiTransitions: ['init', 'start', 'stop', 'getState', 'createController'],
  KSheet: ['init', 'start', 'stop', 'show', 'hide', 'getState', 'createController'],
  ModalMgr: ['init', 'createSupervisor', 'createController', 'createModal'],
  Coffee: ['init', 'start', 'stop', 'toggle', 'startSession', 'endSession', 'setState',
    'bindHotkeys', 'getState', 'createController', 'createCaffeinateAdapter',
    'createCaffeinateActions'],
};

test('utility Spoons export their documented surface', () => {
  for (const [name, functions] of Object.entries(EXPECTED)) {
    const spoon = loadSpoon(name);
    assert.equal(typeof spoon, 'object', `${name}: init.js must set module.exports to an object`);
    for (const fn of functions) {
      assert.equal(typeof spoon[fn], 'function', `${name}.${fn}() must exist`);
    }
  }
});

test('loading and init() touch no Hammerspoon API', () => {
  for (const name of Object.keys(EXPECTED)) {
    const original = globalThis.hs;
    globalThis.hs = hostileHs(name);
    try {
      // The require is cached by now, so this exercises the same path
      // hs.spoons.load() takes on a reload: the cached object, then init() again.
      const spoon = loadSpoon(name);
      assert.doesNotThrow(() => spoon.init(), `${name}.init() must be inert`);
      assert.doesNotThrow(() => spoon.init(), `${name}.init() must be safe to call twice`);
    } finally {
      globalThis.hs = original;
    }
  }
});

test('ModalMgr fails loudly when the native modal API is absent', () => {
  const ModalMgr = loadSpoon('ModalMgr');
  const original = globalThis.hs;
  globalThis.hs = {};
  try {
    assert.throws(() => ModalMgr.createModal(), /unavailable/);
  } finally {
    globalThis.hs = original;
  }
});

test('ModalMgr supervisor stays a framework: action bodies are injected, not required', () => {
  const ModalMgr = loadSpoon('ModalMgr');
  const created = [];
  const unavailable = [];
  const hs = {
    hotkey: {
      // Capture the callback so a keypress can be simulated.
      create(mods, key, callback) {
        const handle = { mods, key, callback, message: '', enable: () => true, destroy() {} };
        created.push(handle);
        return handle;
      },
      getHotkeys: () => [],
      assignable: () => true,
    },
    application: { matchingBundleID: () => false },
    task: { runAsync: () => Promise.resolve({ exitCode: 0 }) },
  };
  const supervisor = options => ModalMgr.createSupervisor({
    hs, gridConfig: { hotkeys: { super: ['ctrl', 'cmd', 'alt'] } }, ...options,
  });

  // No handlers supplied: binding must still succeed, because the supervisor
  // resolves handlers only when a key is actually pressed. This is what lets the
  // bundle stay free of a require() reaching back into the config.
  const bare = supervisor({ keys: ['a'], onUnavailable: message => unavailable.push(message) });
  bare.start();
  assert.deepEqual(created.map(item => item.key), ['a']);
  assert.equal(unavailable.length, 0, 'binding must not report a missing handler');

  // Pressing it with no handler is reported through onUnavailable, not thrown at
  // the keypress, so one missing handler cannot break the keyboard.
  assert.doesNotThrow(() => created[0].callback());
  assert.equal(unavailable.length, 1);
  assert.match(unavailable[0], /no 'showAppActions' handler/);
  bare.stop();

  // With a handler injected, the keypress reaches it — and only on the keypress.
  const calls = [];
  const wired = supervisor({
    keys: ['/'],
    handlers: { launchEspansoSearch: () => { calls.push('/'); return true; } },
  });
  wired.start();
  const pressed = created.at(-1);
  assert.equal(pressed.key, '/');
  assert.deepEqual(calls, [], 'creating the binding must not invoke the handler');
  pressed.callback();
  assert.deepEqual(calls, ['/']);
  wired.stop();
});

test('Coffee restores v1 duration parity and the Caffeine setState() surface', () => {
  const Coffee = loadSpoon('Coffee');
  // v1: spoon.Coffee.durations = { 15, 30, 60, 120, 300 }
  assert.deepEqual(Coffee.durations, [15, 30, 60, 120, 300]);
  // The boolean switch the Actions Grid adapter drives.
  assert.equal(typeof Coffee.setState, 'function');
  // Timed expiry layered on top of any setState(bool) target.
  const transitions = [];
  const timers = [];
  const adapter = Coffee.createCaffeinateAdapter(
    { setState: value => transitions.push(value) },
    {
      application: { matchingBundleID: () => false },
      timer: { doAfter: (seconds, callback) => { const t = { seconds, callback, stop() {} }; timers.push(t); return t; } },
    },
  );
  adapter.startSession(30);
  assert.deepEqual(timers.map(t => t.seconds), [1800]);
  assert.deepEqual(transitions, [true]);
  adapter.endSession();
  assert.deepEqual(transitions, [true, false]);
});
