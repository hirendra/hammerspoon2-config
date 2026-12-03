const test = require('node:test');
const assert = require('node:assert/strict');

// modules/notify.js and the grid helpers in modules/grid-cards.js.
const { notifier } = require('../modules/notify.js');
const { requireGridCraft, chunkRows, isGridAction } = require('../modules/grid-cards.js');

function captureWarnings(fn) {
  const warnings = [];
  const original = console.warn;
  console.warn = (...args) => warnings.push(args.join(' '));
  try { fn(); } finally { console.warn = original; }
  return warnings;
}

test('notify shows a notification with the given title', () => {
  const shown = [];
  notifier({ notify: { show: (title, text) => shown.push([title, text]) } }, 'Thaw')(42);
  assert.deepEqual(shown, [['Thaw', '42']]);
});

test('notify falls back to the console and never throws', () => {
  assert.deepEqual(captureWarnings(() => notifier({}, 'Thaw', 'Thaw grid')('no app')), ['[Thaw grid] no app']);
  const broken = { notify: { show() { throw new Error('denied'); } } };
  const warnings = captureWarnings(() => notifier(broken, 'Notes')('hi'));
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /^\[Notes\] Notification failed: Error: denied; hi$/);
});

test('requireGridCraft names every missing function', () => {
  const GridCraft = { Action: { new() {} }, Icon: {} };
  assert.doesNotThrow(() => requireGridCraft(GridCraft, ['Action.new']));
  assert.throws(() => requireGridCraft(GridCraft, ['Action.new', 'Icon.phosphor', 'Grid.new']),
    /GridCraft API missing: Icon\.phosphor, Grid\.new/);
  assert.throws(() => requireGridCraft(undefined, ['Grid.new']), TypeError);
});

test('chunkRows splits a list into rows; isGridAction recognises built actions', () => {
  assert.deepEqual(chunkRows([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(chunkRows([], 5), []);
  assert.equal(isGridAction({ classes: [], handler() {} }), true);
  assert.equal(isGridAction({ key: 'a' }), false);
});
