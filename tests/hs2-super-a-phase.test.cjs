'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSuperHotkeys } = require('../modules/super-hotkeys.js');

function makeHarness({ enableResult = true, firstDestroyThrows = false } = {}) {
  const created = [];
  const assignabilityChecks = [];
  const unavailable = [];
  let destroyAttempts = 0;
  const hs = {
    hotkey: {
      create(mods, key, callback) {
        const hotkey = {
          mods: [...mods], key, callback, message: '',
          enable() { return enableResult; },
          destroy() {
            destroyAttempts += 1;
            if (firstDestroyThrows && destroyAttempts === 1) throw new Error('temporary destroy failure');
          },
        };
        created.push(hotkey);
        return hotkey;
      },
      getHotkeys() { return []; },
      assignable(mods, key) { assignabilityChecks.push({ mods: [...mods], key }); return true; },
    },
    application: { matchingBundleID() { return false; } },
    task: { runAsync() { return Promise.resolve({ exitCode: 0 }); } },
  };
  const controller = keys => createSuperHotkeys({
    hs,
    gridConfig: { hotkeys: { super: ['ctrl', 'cmd', 'alt'] } },
    GridCraft: {},
    keys,
    onUnavailable: message => unavailable.push(message),
  });
  return { controller, created, assignabilityChecks, unavailable, get destroyAttempts() { return destroyAttempts; } };
}

test('Super+A phase selects only the App Actions chord and does not invoke its chooser', () => {
  const h = makeHarness();
  const controller = h.controller(['a']);

  assert.deepEqual(controller.getState().keys.map(item => item.key), ['a']);
  controller.start();
  assert.deepEqual(h.created.map(item => item.key), ['a']);
  assert.deepEqual(h.assignabilityChecks.map(item => item.key), ['a']);
  assert.equal(controller.getState().active, true);
  assert.equal(controller.getState().count, 1);
  assert.equal(h.created[0].message, 'App Actions');

  // Startup registers the callback but does not execute any app-specific child action.
  controller.stop();
  assert.equal(controller.getState().active, false);
});

test('Super+/ phase can be selected alongside Super+A; binding it invokes no Espanso child action', () => {
  const h = makeHarness();
  const controller = h.controller(['a', '/']);

  assert.deepEqual(controller.getState().keys.map(item => item.key), ['a', '/']);
  controller.start();
  assert.deepEqual(h.created.map(item => item.key), ['a', '/']);
  assert.deepEqual(h.assignabilityChecks.map(item => item.key), ['a', '/']);
  assert.equal(h.created[1].message, 'Espanso Search');
  assert.equal(controller.getState().count, 2);
  controller.stop();
  assert.equal(controller.getState().active, false);
});

test('Super+/ invokes the current Espanso CLI search command', async () => {
  const usageTracker = require('../modules/usage-tracker.js');
  const originalRecord = usageTracker.record;
  usageTracker.record = () => true;
  const { launchEspansoSearch } = require('../modules/super-actions.js');
  const calls = [];
  const hs = {
    task: { runAsync: async (...args) => { calls.push(args); return { exitCode: 0 }; } },
    notify: { show() {} },
  };

  try {
    assert.equal(await launchEspansoSearch({ hs }), true);
    assert.deepEqual(calls, [['/opt/homebrew/bin/espanso', ['cmd', 'search'], {}]]);
  } finally {
    usageTracker.record = originalRecord;
  }
});

test('omitting the selection binds both Super keys; invalid selections fail closed', () => {
  const h = makeHarness();
  const controller = h.controller(undefined);
  controller.start();
  assert.deepEqual(h.created.map(item => item.key), ['a', '/']);
  controller.stop();
  assert.throws(() => h.controller(['q']), /keys must be a non-empty array/);
  assert.throws(() => h.controller(['w']), /keys must be a non-empty array/, 'window hints were dropped');
  assert.throws(() => h.controller(['a', 'a']), /keys must be a non-empty array/);
});

test('failed partial startup retains cleanup handles until stop retries successfully', () => {
  const h = makeHarness({ enableResult: false, firstDestroyThrows: true });
  const controller = h.controller(['a']);

  assert.throws(() => controller.start(), /Could not enable Super\+a/);
  assert.deepEqual(controller.getState(), {
    active: true, cleanupPending: true, count: 1,
    keys: [{ key: 'a', label: 'App Actions' }],
  });
  assert.equal(h.unavailable.length, 1);
  assert.throws(() => controller.start(), /rollback is incomplete/);
  controller.stop();
  assert.equal(h.destroyAttempts, 2);
  assert.deepEqual(controller.getState(), {
    active: false, cleanupPending: false, count: 0,
    keys: [{ key: 'a', label: 'App Actions' }],
  });
});

test('window hints were dropped: modules/window-hints.js is gone and no handler remains', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  assert.equal(fs.existsSync(path.join(__dirname, '..', 'modules/window-hints.js')), false);
  assert.deepEqual(Object.keys(require('../modules/super-actions.js')).sort(), ['launchEspansoSearch', 'showAppActions']);
});
