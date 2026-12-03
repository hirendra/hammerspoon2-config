'use strict';

// Structural contract for every .spoon2 bundle in the personal config.
//
// A .spoon2 bundle is meant to be a single installable unit: Hammerspoon 2 copies
// the directory into Spoons/ and loads it, and `require()` inside it resolves
// relative to the bundle. A bundle that requires `../../modules/foo.js` is not a
// migrated Spoon — it is a nameplate over config code, and it breaks the moment the
// directory is installed anywhere else.
//
// This test is the guard against that regressing. It is deliberately a text scan
// rather than a load: it must hold for bundles that cannot be required outside the
// Hammerspoon runtime (GridCraft, FadeLogo).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const SPOONS_DIR = path.join(__dirname, '..', 'Spoons');
const REQUIRED_MANIFEST_FIELDS = ['name', 'author', 'version', 'description'];

function listBundles() {
  return fs.readdirSync(SPOONS_DIR, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && entry.name.endsWith('.spoon2'))
    .map(entry => entry.name)
    .sort();
}

function listJavaScript(dir) {
  const found = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...listJavaScript(full));
    else if (entry.name.endsWith('.js')) found.push(full);
  }
  return found;
}

test('every Spoons/ entry is a .spoon2 bundle', () => {
  const strays = fs.readdirSync(SPOONS_DIR, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && !entry.name.endsWith('.spoon2'))
    .map(entry => entry.name);
  assert.deepEqual(strays, [], 'a directory without the .spoon2 suffix will not be recognised as a Spoon');
});

test('each bundle has a valid manifest naming itself', () => {
  const bundles = listBundles();
  assert.ok(bundles.length >= 11, `expected the migrated Spoon set, found ${bundles.length}`);
  for (const bundle of bundles) {
    const manifestPath = path.join(SPOONS_DIR, bundle, 'spoon.json');
    assert.ok(fs.existsSync(manifestPath), `${bundle}: spoon.json is required`);
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    for (const field of REQUIRED_MANIFEST_FIELDS) {
      assert.equal(typeof manifest[field], 'string', `${bundle}.${field} must be a string`);
      assert.ok(manifest[field].trim(), `${bundle}.${field} must be non-empty`);
    }
    // hs.spoons.load() keys the Spoon by manifest name, so a mismatch silently
    // registers it under the wrong key.
    assert.equal(manifest.name, bundle.replace(/\.spoon2$/, ''), `${bundle}: manifest name must match the directory`);
    assert.ok(fs.existsSync(path.join(SPOONS_DIR, bundle, 'init.js')), `${bundle}: init.js is required`);
  }
});

test('no bundle requires a path outside itself', () => {
  const offenders = [];
  for (const bundle of listBundles()) {
    const bundleRoot = path.join(SPOONS_DIR, bundle);
    for (const file of listJavaScript(bundleRoot)) {
      const source = fs.readFileSync(file, 'utf8');
      for (const match of source.matchAll(/require\(\s*['"]([^'"]+)['"]\s*\)/g)) {
        const target = match[1];
        // Bare specifiers are node/host builtins, not config paths; only relative
        // and absolute requires can escape the bundle.
        if (!target.startsWith('.') && !target.startsWith('/')) continue;
        const resolved = path.resolve(path.dirname(file), target);
        if (!resolved.startsWith(bundleRoot + path.sep)) {
          offenders.push(`${path.relative(SPOONS_DIR, file)} -> ${target}`);
        }
      }
    }
  }
  assert.deepEqual(offenders, [], 'these requires escape their bundle, so the Spoon is not self-contained');
});

test('every require inside a bundle resolves', () => {
  const missing = [];
  for (const bundle of listBundles()) {
    const bundleRoot = path.join(SPOONS_DIR, bundle);
    for (const file of listJavaScript(bundleRoot)) {
      const source = fs.readFileSync(file, 'utf8');
      for (const match of source.matchAll(/require\(\s*['"](\.[^'"]+)['"]\s*\)/g)) {
        const resolved = path.resolve(path.dirname(file), match[1]);
        if (!fs.existsSync(resolved)) missing.push(`${path.relative(SPOONS_DIR, file)} -> ${match[1]}`);
      }
    }
  }
  assert.deepEqual(missing, [], 'a require inside a bundle points at a file that does not exist');
});

test('modules/spoons.js inventory matches the Spoons directory', () => {
  // The earlier free-text audit drifted out of date and described migrated Spoons
  // as unported. This keeps the inventory honest.
  const inventory = require('../modules/spoons.js');
  const { missing, undocumented } = inventory.verify();
  assert.deepEqual(missing, [], 'inventory lists bundles that are not on disk');
  assert.deepEqual(undocumented, [], 'these bundles exist but are not described in the inventory');
});

test('every hs.spoons.load() argument in init.js resolves to a real bundle', () => {
  // This is the check that was missing, and its absence broke the config.
  //
  // hs.spoons.load() (hs.loadSpoon() before Hammerspoon 2 0.0.17) treats its argument as a literal directory name under Spoons/ —
  // it does NOT append `.spoon2`. init.js loaded the grid engine as
  // `hs.loadSpoon("GridCraft")`, which only resolved because an unsuffixed
  // duplicate directory sat beside the real bundle. Removing that duplicate made
  // the very first loadSpoon() throw, and because it runs before every hotkey
  // registration, the entire config died — not just the grid that needed it.
  //
  // Asserting the directory naming convention (as the first test here does) was not
  // enough: it described what the tree looked like, not what the runtime demands.
  const initPath = path.join(__dirname, '..', 'init.js');
  const source = fs.readFileSync(initPath, 'utf8');

  const names = [...source.matchAll(/hs\.spoons\.load\(\s*["']([^"']+)["']\s*\)/g)].map(m => m[1]);
  assert.ok(names.length > 0, 'expected init.js to load at least one Spoon by literal name');
  for (const name of names) {
    assert.ok(fs.existsSync(path.join(SPOONS_DIR, name)),
      `hs.spoons.load(${JSON.stringify(name)}) has no matching directory in Spoons/`);
    assert.ok(fs.existsSync(path.join(SPOONS_DIR, name, 'spoon.json')),
      `hs.spoons.load(${JSON.stringify(name)}) resolves to a directory with no spoon.json`);
  }

  // The indirect loads go through a name -> directory table; check those too.
  const table = source.match(/const spoonPackages = \{([\s\S]*?)\};/);
  assert.ok(table, 'expected the spoonPackages table in init.js');
  for (const match of table[1].matchAll(/["']?([A-Za-z]+)["']?\s*:\s*["']([^"']+)["']/g)) {
    const [, key, dir] = match;
    assert.ok(fs.existsSync(path.join(SPOONS_DIR, dir, 'spoon.json')),
      `spoonPackages.${key} points at ${dir}, which is not a valid bundle`);
  }
});

test('no config code calls hs.loadSpoon(), which Hammerspoon 2 0.0.17 removed', () => {
  // Its removal threw at the GridCraft load in init.js, above every hotkey
  // registration, and left the config with zero hotkeys.
  const root = path.join(__dirname, '..');
  const offenders = [];
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (['node_modules', '.git', 'tests', 'graphify-out'].includes(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.js')) {
        // A real call, not one quoted in a string (modules/spoons.js describes v1's
        // Lua `hs.loadSpoon("GridTile")`) or mentioned in a comment.
        fs.readFileSync(full, 'utf8').split('\n').forEach((line, i) => {
          const at = line.search(/\bhs\.loadSpoon\s*\(/);
          if (at < 0 || /^\s*(\/\/|\*)/.test(line)) return;
          const quotes = (line.slice(0, at).match(/["'`]/g) || []).length;
          if (quotes % 2 === 0) offenders.push(`${path.relative(root, full)}:${i + 1}`);
        });
      }
    }
  };
  walk(root);
  assert.deepEqual(offenders, []);
});
