'use strict';

// Spoons/Clipboard.spoon2: clipboard history at Super+V as a GridCraft grid.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createClipboard, label, IGNORED_TYPES } = require('../Spoons/Clipboard.spoon2/lib/clipboard.js');

const SUPER = ['ctrl', 'cmd', 'alt'];
const DIR = '/Users/someone/Library/Application Support/Hammerspoon 2/clipboard-history';

function harness({ files = {}, checkChord, pasteOnSelect, frontmost, typeKey } = {}) {
  const disk = { ...files };
  const grids = [];
  const bound = [];
  const listeners = [];
  const board = { types: [], text: null, image: null, changeCount: 1, writes: [], timers: [], keys: [], typed: [] };
  const hs = {
    fs: {
      exists: p => p in disk || p === DIR,
      read: p => disk[p],
      write: (p, content) => { disk[p] = content; return true; },
      mkdir: () => true,
      deletePath: p => { delete disk[p]; return true; },
    },
    pasteboard: {
      on: (event, fn) => listeners.push(fn),
      off: (event, fn) => listeners.splice(listeners.indexOf(fn), 1),
      types: () => board.types,
      readString: () => board.text,
      readImage: () => board.image,
      writeString: text => { board.writes.push(text); board.changeCount++; return true; },
      writeImage: image => { board.writes.push(image); board.changeCount++; return true; },
      get changeCount() { return board.changeCount; },
    },
    timer: { doAfter: (seconds, fn) => { board.timers.push(seconds); fn(); } },
    eventtap: { keyStroke: (mods, key) => board.keys.push(`${mods.join('+')}+${key}`),
      keyStrokes: text => board.typed.push(text) },
    ...(frontmost && { application: { frontmost } }),
    hotkey: { bind: (mods, key, fn) => { const hotkey = { mods, key, fn, destroyed: false, destroy() { this.destroyed = true; } }; bound.push(hotkey); return hotkey; } },
  };
  const GridCraft = {
    Action: { new: spec => ({ ...spec }) },
    Icon: { phosphor: (name, weight) => ({ phosphor: name, weight }), fileContents: (file, type) => ({ file, type }),
      forApplication: (target, isBundleID) => ({ app: target, isBundleID }) },
    Grid: { new: (mods, key, rows, title, config) => {
      const grid = { mods, key, rows, title, config, started: false, destroyed: false,
        start() { this.started = true; return this; }, destroy() { this.destroyed = true; } };
      grids.push(grid);
      return grid;
    } },
  };
  const gridConfig = { createGridConfig: () => ({ animationMs: 50 }) };
  const HSImage = { fromPath: file => ({ fromFile: file }) };
  const clipboard = createClipboard({ hs, GridCraft, gridConfig, HSImage, mods: SUPER, key: 'v', chord: 'Super+V',
    dir: `${DIR}/`, size: 3, checkChord, pasteOnSelect,
    ...(typeKey && { typeMods: ['alt'], typeKey, typeChord: 'Alt+V' }), now: () => new Date(2026, 10, 25, 16, 4, 12) });
  // Simulates a copy in another app: new contents, then the watcher fires.
  const copy = ({ text = null, image = null, types = text ? ['public.utf8-plain-text'] : ['public.png'] }) => {
    Object.assign(board, { text, image, types });
    board.changeCount++;
    listeners.forEach(fn => fn(board.changeCount));
  };
  return { clipboard, hs, disk, grids, bound, listeners, board, copy };
}

const descriptions = grid => grid.rows.map(row => row.map(card => `${card.key || '-'}:${card.description}`));

test('creating it is inert; start() watches the clipboard and binds Super+V', () => {
  const h = harness();
  assert.deepEqual([h.listeners.length, h.bound.length], [0, 0]);
  h.clipboard.start();
  assert.equal(h.listeners.length, 1);
  assert.deepEqual([h.bound[0].mods, h.bound[0].key], [SUPER, 'v']);
  assert.equal(h.clipboard.getState().active, true);
});

test('Super+V shows a grid: a letter per entry, newest first, and Clear all on the last row', () => {
  const h = harness();
  h.clipboard.start();
  h.copy({ text: 'first' });
  h.copy({ text: '  second\n  line  ' });
  h.bound[0].fn();
  const grid = h.grids[0];
  assert.equal(grid.title, 'Clipboard');
  assert.equal(grid.started, true);
  assert.deepEqual([grid.mods, grid.key], [[], null], 'the grid opens from Super+V, not its own chord');
  assert.deepEqual(descriptions(grid), [['a:second line', 'b:first'], ['0:Clear all']]);
});

test('picking a card copies that entry again and moves it to the top, without adding a duplicate', () => {
  const h = harness();
  h.clipboard.start();
  h.copy({ text: 'one' });
  h.copy({ text: 'two' });
  h.bound[0].fn();
  h.grids[0].rows[0].find(card => card.key === 'b').handler();
  assert.deepEqual(h.board.writes, ['one']);
  h.listeners.forEach(fn => fn(h.board.changeCount)); // the watcher sees our own write
  assert.deepEqual(h.clipboard.entries().map(e => e.text), ['one', 'two']);
});

test('with pasteOnSelect, picking a card also presses Cmd+V after the grid closes; without it, nothing is pasted', () => {
  const on = harness({ pasteOnSelect: true });
  on.clipboard.start();
  on.copy({ text: 'paste me' });
  on.bound[0].fn();
  on.grids[0].rows[0][0].handler();
  assert.deepEqual(on.board.writes, ['paste me']);
  assert.deepEqual([on.board.timers, on.board.keys], [[0.2], ['cmd+v']]);
  assert.equal(on.clipboard.getState().pasteOnSelect, true);

  const off = harness();
  off.clipboard.start();
  off.copy({ text: 'copy only' });
  off.bound[0].fn();
  off.grids[0].rows[0][0].handler();
  assert.deepEqual([off.board.writes, off.board.keys], [['copy only'], []]);
});

test('copying text already in the history moves it up; the oldest entry goes past `size`', () => {
  const h = harness();
  h.clipboard.start();
  for (const text of ['a', 'b', 'c', 'a', 'd']) h.copy({ text });
  assert.deepEqual(h.clipboard.entries().map(e => e.text), ['d', 'a', 'c']);
});

test('copies marked private or temporary (password managers) are never recorded', () => {
  const h = harness();
  h.clipboard.start();
  for (const type of IGNORED_TYPES) h.copy({ text: 'hunter2-secret', types: ['public.utf8-plain-text', type] });
  assert.deepEqual(h.clipboard.entries(), []);
  assert.ok(IGNORED_TYPES.includes('org.nspasteboard.ConcealedType'));
});

test('an image is saved as a PNG in the history folder and shown on its card', () => {
  const h = harness();
  h.clipboard.start();
  const saved = [];
  h.copy({ image: { size: { w: 2141, h: 996 }, saveToFile: file => { saved.push(file); return true; } } });
  assert.deepEqual(saved, [`${DIR}/20261125T160412.png`]);
  const [entry] = h.clipboard.entries();
  assert.deepEqual(entry, { type: 'image', file: `${DIR}/20261125T160412.png`, width: 2141, height: 996 });
  h.bound[0].fn();
  const card = h.grids[0].rows[0][0];
  assert.equal(card.description, 'Image 2141×996');
  assert.deepEqual(card.icon, { file: `${DIR}/20261125T160412.png`, type: 'png' });
  card.handler();
  assert.deepEqual(h.board.writes, [{ fromFile: `${DIR}/20261125T160412.png` }]);
});

test('Clear all empties the history and deletes its images, and the file says so', () => {
  const h = harness();
  h.clipboard.start();
  h.copy({ text: 'keep me?' });
  h.disk[`${DIR}/x.png`] = 'png';
  h.copy({ image: { size: { w: 1, h: 1 }, saveToFile: file => { h.disk[file] = 'png'; return true; } } });
  h.bound[0].fn();
  h.grids[0].rows.at(-1)[0].handler();
  assert.deepEqual(h.clipboard.entries(), []);
  assert.equal(`${DIR}/20261125T160412.png` in h.disk, false);
  assert.equal(h.disk[`${DIR}/history.json`], '[]');
  h.bound[0].fn();
  assert.deepEqual(descriptions(h.grids[1]), [['-:Nothing copied yet'], ['0:Clear all']]);
  assert.equal(h.grids[0].destroyed, true, 'each Super+V replaces the previous grid');
});

test('the history survives a reload; a missing image file is dropped', () => {
  const saved = JSON.stringify([{ type: 'text', text: 'kept' }, { type: 'image', file: `${DIR}/gone.png`, width: 1, height: 1 }]);
  const h = harness({ files: { [`${DIR}/history.json`]: saved } });
  h.clipboard.start();
  assert.deepEqual(h.clipboard.entries(), [{ type: 'text', text: 'kept' }]);
});

test('a taken chord binds nothing and watches nothing; stop() releases both', () => {
  const taken = harness({ checkChord: (m, k, chord) => { throw new Error(`${chord} is already registered`); } });
  assert.throws(() => taken.clipboard.start(), /Super\+V is already registered/);
  assert.deepEqual([taken.bound.length, taken.listeners.length], [0, 0]);
  const h = harness();
  h.clipboard.start().stop();
  assert.equal(h.bound[0].destroyed, true);
  assert.equal(h.listeners.length, 0);
});

test('each entry remembers the app it was copied from; text cards show that app\'s icon', () => {
  let front = { bundleID: 'com.apple.Safari', name: 'Safari' };
  const h = harness({ frontmost: () => front });
  h.clipboard.start();
  h.copy({ text: 'from safari' });
  front = { bundleID: 'com.apple.Notes', name: 'Notes' };
  h.copy({ text: 'from notes' });
  h.copy({ image: { size: { w: 4, h: 3 }, saveToFile: () => true } });
  assert.deepEqual(h.clipboard.entries().map(e => e.app), ['com.apple.Notes', 'com.apple.Notes', 'com.apple.Safari']);
  h.bound[0].fn();
  const [image, notes, safari] = h.grids[0].rows[0];
  assert.deepEqual(notes.icon, { app: 'com.apple.Notes', isBundleID: true });
  assert.deepEqual(safari.icon, { app: 'com.apple.Safari', isBundleID: true });
  assert.equal(image.icon.type, 'png', 'an image card still shows the image');
  front = { bundleID: 'com.apple.TextEdit' };
  h.copy({ text: 'from safari' });
  assert.equal(h.clipboard.entries()[0].app, 'com.apple.TextEdit', 'copying the same text again takes the new source app');
});

test('with no known source app, a text card falls back to the clipboard icon and stores no app', () => {
  const h = harness({ frontmost: () => { throw new Error('no AX'); } });
  h.clipboard.start();
  h.copy({ text: 'mystery' });
  assert.deepEqual(h.clipboard.entries(), [{ type: 'text', text: 'mystery' }]);
  h.bound[0].fn();
  assert.deepEqual(h.grids[0].rows[0][0].icon, { phosphor: 'clipboard', weight: 'regular' });
});

test('labels are one line and short', () => {
  assert.equal(label({ type: 'text', text: 'a\n\tb' }), 'a b');
  assert.equal(label({ type: 'text', text: 'x'.repeat(100) }).length, 48);
});

test('init.js starts it at Super+V from the clipboardHistory settings, and the example has them', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'init.js'), 'utf8');
  assert.match(source, /Clipboard: "Clipboard\.spoon2"/);
  assert.match(source, /globalThis\.clipboardHistory = startController\("clipboard history", "Super\+V"/);
  assert.match(source, /mods: SUPER, key: "v", chord: "Super\+V"/);
  assert.doesNotMatch(source, /hs_clipboard-gt|hammer2spoons/);
  for (const file of ['../config/user.example.js', './fixtures/user.js']) {
    const settings = require(file)({ home: '/Users/x' }).clipboardHistory;
    assert.deepEqual(Object.keys(settings).sort(), ['dir', 'enabled', 'pasteOnSelect', 'size', 'typeChord', 'typeKey', 'typeMods']);
  }
});

test('Spoons/Clipboard.spoon2/init.js exports the controller and loading it is inert', () => {
  const spoon = require('../Spoons/Clipboard.spoon2/init.js');
  assert.equal(spoon.createController, createClipboard);
  assert.equal(spoon.init(), spoon);
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'Spoons/Clipboard.spoon2/spoon.json'), 'utf8'));
  assert.equal(manifest.name, 'Clipboard');
  assert.match(manifest.author, /@users\.noreply\.github\.com>$/);
});

test('the type chord types the clipboard text without recording it or touching the pasteboard', () => {
  const h = harness({ typeKey: 'v' });
  h.clipboard.start();
  assert.deepEqual(h.bound.map(b => [b.mods, b.key]), [[SUPER, 'v'], [['alt'], 'v']]);
  h.copy({ text: 'hunter2-secret', types: ['public.utf8-plain-text', 'org.nspasteboard.ConcealedType'] });
  h.bound[1].fn();
  assert.deepEqual(h.board.typed, ['hunter2-secret']);
  assert.deepEqual(h.board.writes, []);
  assert.deepEqual(h.clipboard.entries(), []);
});

test('the type chord does nothing on a clipboard without text, and is off unless configured', () => {
  const h = harness({ typeKey: 'v' });
  h.clipboard.start();
  h.copy({ image: { size: { w: 1, h: 1 }, saveToFile: () => true } });
  h.bound[1].fn();
  assert.deepEqual(h.board.typed, []);
  assert.equal(harness().bound.length, 0);
  const plain = harness(); plain.clipboard.start();
  assert.equal(plain.bound.length, 1);
});
