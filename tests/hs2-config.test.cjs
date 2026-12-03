const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Personal settings live in config/user.js; config/user.example.js has the same
// shape with placeholders and is used when user.js is absent. Under Node the suite
// runs on tests/fixtures/user.js. A public copy has no config/user.js, so checks on
// it are skipped there.
const root = path.join(__dirname, '..');
const userFile = path.join(root, 'config', 'user.js');
const hasUser = fs.existsSync(userFile);
const user = hasUser ? require(userFile)({ home: '/h' }) : null;
const example = require('../config/user.example.js')({ home: '/h' });
const fixture = require('./fixtures/user.js')({ home: '/h' });
const configs = [['example', example], ['fixture', fixture], ...(hasUser ? [['user', user]] : [])];

// Keys of nested plain objects, as dotted paths. Arrays, regexes and strings are
// leaves: their contents are personal and may differ.
function shape(value, prefix = '') {
  if (!value || typeof value !== 'object' || Array.isArray(value) || value instanceof RegExp) return [prefix];
  return Object.keys(value).flatMap(key => shape(value[key], prefix ? `${prefix}.${key}` : key)).sort();
}

const ignore = new Set(['launchers.reserved']);
const strip = keys => keys.filter(key => ![...ignore].some(prefix => key === prefix || key.startsWith(`${prefix}.`)));

test('user.example.js has exactly the same settings as user.js', { skip: !hasUser && 'no config/user.js' }, () => {
  assert.deepEqual(strip(shape(example)), strip(shape(user)));
});

test('the test config has exactly the same settings as user.example.js', () => {
  assert.deepEqual(strip(shape(fixture)), strip(shape(example)));
});

test('the loader falls back to the example only when user.js is missing', () => {
  const { isMissingUserFile } = require('../config/index.js');
  // Hammerspoon 2 and Node word a missing module like this.
  assert.ok(isMissingUserFile(new Error("Cannot find module '/x/config/user.js' (from: /x/config/index.js)")));
  assert.ok(isMissingUserFile(new Error("Cannot find module './user.js'\nRequire stack:\n- /x/config/index.js")));
  // A broken user.js, or a missing file it needs, must not fall back silently.
  assert.ok(!isMissingUserFile(new SyntaxError('Unexpected token } in user.js')));
  assert.ok(!isMissingUserFile(new Error("Cannot find module './secrets.js'\nRequire stack:\n- /x/config/user.js")));
});

test('under Node the settings come from the test config, never config/user.js', () => {
  const settings = require('../config/index.js');
  assert.equal(settings.source, 'tests/fixtures/user.js');
  assert.ok(!Object.keys(settings).includes('source') && !Object.keys(settings).includes('isMissingUserFile'));
});

test('the test config holds none of your personal values', { skip: !hasUser && 'no config/user.js' }, () => {
  const { personalStrings } = require('../scripts/personal-strings.cjs');
  const src = fs.readFileSync(path.join(__dirname, 'fixtures', 'user.js'), 'utf8');
  for (const value of personalStrings(root)) assert.ok(!src.includes(value), `tests/fixtures/user.js contains a personal value`);
});

test('every Jump To and launcher entry is well formed, with unique keys', () => {
  for (const [label, settings] of configs) {
    const kinds = ['safariTab', 'chromeTab', 'url', 'bunch'];
    const jump = settings.jumpTo;
    assert.equal(new Set(jump.map(e => e.key)).size, jump.length, `${label}: Jump To keys are unique`);
    for (const entry of jump.filter(e => !e.empty)) {
      assert.equal(kinds.filter(kind => entry[kind] !== undefined).length, 1, `${label}: ${entry.target} opens exactly one thing`);
      assert.match(entry.target, /^[a-z0-9-]+$/, `${label}: ${entry.target} is URL-safe`);
    }
    for (const list of ['primary', 'secondary']) {
      const apps = settings.launchers[list];
      assert.equal(new Set(apps.map(a => a.key)).size, apps.length, `${label}: ${list} keys are unique`);
    }
  }
});

test('config consumers read from config/index.js, not hard-coded values', () => {
  const personal = hasUser ? require('../scripts/personal-strings.cjs').personalStrings(root) : [];
  for (const file of ['modules/location.js', 'modules/vpn.js', 'modules/apps.js', 'modules/jumpto.js', 'grids/jump.js', 'modules/grid-config.js', 'modules/browser-router.js']) {
    const src = fs.readFileSync(path.join(root, file), 'utf8');
    assert.match(src, /config\/index\.js|gridConfig\.settings/, file);
    for (const value of personal) assert.ok(!src.includes(value), `${file} hard-codes a personal value`);
  }
});

test('every grid card does exactly one thing, with unique keys per grid', () => {
  const { kindOf } = require('../modules/grid-cards.js');
  const grids = {
    actionsGrid: ['builtin', 'script', 'command', 'url'],
    notesGrid: ['builtin', 'keys', 'app', 'url'],
  };
  for (const [label, settings] of configs) {
    for (const [grid, kinds] of Object.entries(grids)) {
      const all = settings[grid].flat();
      assert.equal(new Set(all.map(card => card.key)).size, all.length, `${label}.${grid}: keys are unique`);
      for (const card of all) assert.doesNotThrow(() => kindOf(card, kinds, `${label}.${grid}`));
    }
    for (const card of settings.launchers.extraRow) assert.doesNotThrow(() => kindOf(card, ['app', 'builtin'], `${label}.extraRow`));
  }
});

test('grid card icons: Phosphor weight from the suffix, images, bundle IDs and app paths', () => {
  const { iconFor, parseKeys } = require('../modules/grid-cards.js');
  const GridCraft = { Icon: {
    phosphor: (name, weight) => ['phosphor', name, weight], fileContents: (p, type) => ['file', p, type],
    forApplication: (id, isBundle) => ['bundle', id, isBundle], fromMacIcon: p => ['app', p],
  } };
  assert.deepEqual(iconFor(GridCraft, 'phosphor:lock'), ['phosphor', 'lock', 'regular']);
  assert.deepEqual(iconFor(GridCraft, 'phosphor:desktop-duotone'), ['phosphor', 'desktop-duotone', 'duotone']);
  assert.deepEqual(iconFor(GridCraft, 'image:/x/icon.png'), ['file', '/x/icon.png', 'image/png']);
  assert.deepEqual(iconFor(GridCraft, 'bundle:a.b'), ['bundle', 'a.b', true]);
  assert.deepEqual(iconFor(GridCraft, '/Applications/X.app'), ['app', '/Applications/X.app']);
  assert.deepEqual(parseKeys('cmd+shift+ctrl+n'), { mods: ['cmd', 'shift', 'ctrl'], key: 'n' });
});

test('the Actions and Notes grids hold no personal paths of their own', () => {
  for (const file of ['grids/actions.js', 'grids/notes.js', 'grids/apps-launchers.js']) {
    const src = fs.readFileSync(path.join(root, file), 'utf8');
    assert.doesNotMatch(src, /\/Applications\/|kmtrigger:|btt:\/\/|homebrew|config-files|Ollama/, file);
  }
});
