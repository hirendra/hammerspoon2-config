const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Module file names use hyphens. grid_config.js and usage_tracker.js were renamed;
// nothing may still load them by their old names.
const root = path.join(__dirname, '..');

test('modules/grid_config.js and modules/usage_tracker.js are renamed to hyphenated names', () => {
  for (const [old, now] of [['modules/grid_config.js', 'modules/grid-config.js'],
    ['modules/usage_tracker.js', 'modules/usage-tracker.js']]) {
    assert.ok(!fs.existsSync(path.join(root, old)), `${old} should be gone`);
    assert.ok(fs.existsSync(path.join(root, now)), `${now} should exist`);
  }
  const snake = fs.readdirSync(path.join(root, 'modules')).filter(name => name.includes('_'));
  assert.deepEqual(snake, [], 'module file names use hyphens');
});
