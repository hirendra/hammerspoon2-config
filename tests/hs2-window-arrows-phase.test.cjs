const test = require('node:test');
const assert = require('node:assert/strict');
const { createWindowModule } = require('../modules/window.js');

const HYPER = ['cmd', 'shift', 'ctrl', 'alt'];

function harness({ occupied = [] } = {}) {
  const bindings = [];
  const assignable = [];
  const destroyed = [];
  const hs = {
    hotkey: {
      bind(mods, key, pressed, released) {
        const item = { mods, key, pressed, released, destroy() { destroyed.push(key); } };
        bindings.push(item);
        return item;
      },
      getHotkeys: () => occupied,
      assignable(mods, key) { assignable.push([mods, key]); return true; },
    },
    application: { matchingBundleID: () => null },
    window: { focusedWindow: () => { throw new Error('window must not be queried during activation'); } },
  };
  return { hs, bindings, assignable, destroyed };
}

test('Phase 12 binds only four Hyper arrows and leaves Hyper+F for Finder', () => {
  const h = harness();
  const controller = createWindowModule({ hs: h.hs, HSRect: function HSRect() {}, keys: ['up', 'down', 'left', 'right'] });
  controller.start();
  assert.deepEqual(h.bindings.map(({ key, mods }) => [key, mods]), ['up', 'down', 'left', 'right'].map(key => [key, HYPER]));
  assert.deepEqual(h.assignable.map(([, key]) => key), ['up', 'down', 'left', 'right']);
  assert.deepEqual(controller.getState(), { active: true, cleanupPending: false, count: 4 });
  controller.stop();
  assert.deepEqual(h.destroyed, ['up', 'down', 'left', 'right']);
});

test('Phase 12 fails closed on a conflicting arrow without binding any key', () => {
  const occupied = [{ mods: HYPER, key: 'left' }];
  const h = harness({ occupied });
  const controller = createWindowModule({ hs: h.hs, HSRect: function HSRect() {}, keys: ['up', 'down', 'left', 'right'] });
  assert.throws(() => controller.start(), /already active.*left/);
  assert.deepEqual(h.bindings, []);
});

test('window module rejects unsupported or duplicate binding selections', () => {
  const h = harness();
  for (const keys of [['m'], ['up', 'up'], 'up']) {
    assert.throws(() => createWindowModule({ hs: h.hs, HSRect: function HSRect() {}, keys }), /unique array of supported binding names/);
  }
});
