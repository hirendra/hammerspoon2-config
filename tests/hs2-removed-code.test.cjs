const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Code removed in 1.14.1 because nothing ran it. Super+A uses modules/app-actions.js,
// and Thaw replaced the Ice grid. (The Alt+M Markdown mode was removed then too, and
// restored, now bound at load, in 1.15.0.)
const root = path.join(__dirname, '..');
const removed = ['modules/actions.js', 'grids/ice.js'];

test('removed modules stay removed and nothing loads them', () => {
  for (const file of removed) assert.ok(!fs.existsSync(path.join(root, file)), `${file} is back`);
  const factories = require('../modules/grids.js');
  assert.ok(!('ice' in factories));
  const init = fs.readFileSync(path.join(root, 'init.js'), 'utf8');
  assert.doesNotMatch(init, /iceGrid|gridFactories\.ice\b/);
});
