const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Hammerspoon 1 is retired, so nothing may refuse to start because v1 "might" be
// running. The old check failed closed: if hs.application.matchingBundleID ever
// went missing, every guarded grid, Spoon and watcher stayed off.
const root = path.join(__dirname, '..');
function sources(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'assets' ? [] : sources(full);
    return entry.name.endsWith('.js') ? [full] : [];
  });
}

test('no code checks whether Hammerspoon 1 is running', () => {
  const files = [path.join(root, 'init.js'), ...['modules', 'grids', 'Spoons']
    .flatMap(dir => sources(path.join(root, dir)))];
  const offenders = files.filter(file => /org\.hammerspoon\.Hammerspoon['"]|ensureV1Stopped|guardControllerStart|v1Running|Hammerspoon 1 is running/
    .test(fs.readFileSync(file, 'utf8')));
  assert.deepEqual(offenders.map(file => path.relative(root, file)), []);
});
