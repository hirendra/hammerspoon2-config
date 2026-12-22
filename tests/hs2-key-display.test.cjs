'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createKeyDisplay, describeKey, addKey, expire, layout, chordMods } = require('../modules/key-display.js');
const { helpLabels } = require('../grids/apps-launchers.js');

const HYPER = ['cmd', 'ctrl', 'alt', 'shift'];
const SUPER = ['cmd', 'ctrl', 'alt'];
const labels = new Map([
  ['cmd+ctrl+alt+shift+b', 'Chrome'], ['cmd+ctrl+alt+t', 'Browser tabs'], ['cmd+ctrl+alt+shift+left', 'Snap window'],
  ['f18', 'Grid Tile'], ['f19', 'Help'],
]);

test('chords show Hyper or Super by name, with what they do', () => {
  assert.deepEqual(describeKey({ flags: HYPER, name: 'b', characters: 'B' }, labels), { kind: 'chord', text: 'Hyper+B · Chrome' });
  assert.deepEqual(describeKey({ flags: SUPER, name: 't', characters: 't' }, labels), { kind: 'chord', text: 'Super+T · Browser tabs' });
  assert.deepEqual(describeKey({ flags: [...HYPER, 'fn'], name: 'left' }, labels), { kind: 'chord', text: 'Hyper+← · Snap window' },
    'fn, which macOS adds to arrow keys, is ignored');
  assert.deepEqual(describeKey({ flags: SUPER, name: 'q' }, labels), { kind: 'chord', text: 'Super+Q' }, 'no label, no dot');
});

test('other chords use the macOS symbols in their usual order', () => {
  assert.equal(describeKey({ flags: ['shift', 'cmd'], name: 'z' }).text, '⇧⌘Z');
  assert.equal(describeKey({ flags: ['cmd', 'ctrl'], name: 'space' }).text, '⌃⌘␣');
  assert.equal(describeKey({ flags: ['alt'], name: 'return' }).text, '⌥↩');
  assert.equal(describeKey({ flags: ['cmd'], name: 'f5' }).text, '⌘F5');
});

test('plain keys are typing; function keys and labelled keys are chords', () => {
  assert.deepEqual(describeKey({ flags: [], name: 'h', characters: 'h' }), { kind: 'text', text: 'h' });
  assert.deepEqual(describeKey({ flags: ['shift'], name: 'h', characters: 'H' }), { kind: 'text', text: 'H' });
  assert.deepEqual(describeKey({ flags: [], name: 'return', characters: '\r' }), { kind: 'text', text: '↩' });
  assert.deepEqual(describeKey({ flags: [], name: 'escape', characters: '\u001b' }), { kind: 'text', text: '⎋' });
  assert.deepEqual(describeKey({ flags: [], name: 'f18' }, labels), { kind: 'chord', text: 'F18 · Grid Tile' });
  assert.deepEqual(describeKey({ flags: [], name: 'f5' }), { kind: 'chord', text: 'F5' });
  assert.deepEqual(describeKey({ flags: [], name: 'f19' }, labels), { kind: 'chord', text: 'Hyper (tap) · Help' });
  assert.deepEqual(describeKey({ flags: [], name: undefined, characters: 'é' }), { kind: 'text', text: 'é' }, 'a key with no name');
});

test('chordMods keeps only the four chord modifiers, in written order', () => {
  assert.deepEqual(chordMods(['shift', 'fn', 'alt', 'cmd', 'ctrl']), ['cmd', 'ctrl', 'alt', 'shift']);
  assert.deepEqual(chordMods(undefined), []);
});

test('typing joins one line until a chord or a pause; at most three lines', () => {
  let lines = [];
  for (const [ch, t] of [['h', 0], ['i', 0.5]]) lines = addKey(lines, { kind: 'text', text: ch }, t);
  assert.deepEqual(lines.map(l => l.text), ['hi']);
  lines = addKey(lines, { kind: 'chord', text: 'Hyper+B · Chrome' }, 1);
  lines = addKey(lines, { kind: 'text', text: 'x' }, 1.2);
  assert.deepEqual(lines.map(l => l.text), ['hi', 'Hyper+B · Chrome', 'x'], 'typing after a chord starts a new line');
  lines = addKey(lines, { kind: 'text', text: 'y' }, 4);
  assert.deepEqual(lines.map(l => l.text), ['Hyper+B · Chrome', 'x', 'y'], 'a pause starts a new line; the oldest goes');
  let long = [];
  for (let i = 0; i < 50; i += 1) long = addKey(long, { kind: 'text', text: String(i % 10) }, i * 0.01);
  assert.equal(long[0].text.length, 40, 'a typing line keeps its last 40 characters');
  assert.ok(long[0].text.endsWith('6789'));
});

test('lines expire 2.5 s after their last key', () => {
  const lines = [{ kind: 'chord', text: 'a', at: 0 }, { kind: 'text', text: 'b', at: 2 }];
  assert.deepEqual(expire(lines, 2.4).map(l => l.text), ['a', 'b']);
  assert.deepEqual(expire(lines, 3).map(l => l.text), ['b']);
  assert.deepEqual(expire(lines, 5), []);
});

test('layout puts the box at the bottom left of the screen, newest line brightest', () => {
  const screen = { x: 100, y: 0, w: 1000, h: 800 };
  const { frame, elements } = layout([{ text: 'one' }, { text: 'two' }], screen, text => text.length * 10);
  assert.equal(frame.x, 140, '40 pt in from the left edge');
  assert.equal(elements[1].textAlignment, 'left');
  assert.ok(frame.y + frame.h < 800 && frame.y + frame.h > 600, 'near the bottom');
  assert.equal(elements.length, 3);
  assert.equal(elements[1].textColor.alpha < elements[2].textColor.alpha, true);
  const wide = layout([{ text: 'x' }], screen, () => 5000).frame;
  assert.ok(wide.w <= 900, 'never wider than 90% of the screen');
});

function mockHs() {
  const calls = { binds: [], watchers: [], canvases: [], timers: [] };
  const hs = {
    hotkey: { bind: (mods, key, fn) => { const hk = { mods, key, fn, destroyed: false, destroy() { this.destroyed = true; } }; calls.binds.push(hk); return hk; } },
    eventtap: {
      eventTypes: { keyDown: 10 },
      addWatcher: (types, fn, listenOnly) => {
        const tap = { types, fn, listenOnly, running: false, start() { this.running = true; return this; }, stop() { this.running = false; return this; } };
        calls.watchers.push(tap);
        return tap;
      },
    },
    keycodes: { names: { 11: 'b', 4: 'h', 34: 'i', 17: 't' } },
    canvas: {
      create: () => {
        const c = { shown: false, destroyed: false, elements: [], frame: null, level: () => c, behaviorList: () => c, ignoreMouseEvents: () => c,
          minimumTextSize: (attrs, text) => ({ w: text.length * 12, h: 28 }),
          setFrame(f) { this.frame = f; }, replaceElements(e) { this.elements = e; }, show() { this.shown = true; }, hide() { this.shown = false; }, destroy() { this.destroyed = true; } };
        calls.canvases.push(c);
        return c;
      },
    },
    timer: { doAfter: (seconds, fn) => { const t = { seconds, fn, stopped: false, stop() { this.stopped = true; } }; calls.timers.push(t); return t; } },
    screen: { main: () => ({ frame: { x: 0, y: 0, w: 1440, h: 900 } }) },
  };
  return { hs, calls };
}

test('the chord toggles a listen-only watcher; hiding removes everything', () => {
  const { hs, calls } = mockHs();
  let now = 100;
  const checked = [];
  const display = createKeyDisplay({ hs, mods: SUPER, key: 'k', chord: 'Super+K', checkChord: (...a) => checked.push(a), labels, clock: () => now });
  display.start();
  assert.deepEqual(checked, [[SUPER, 'k', 'Super+K']]);
  assert.equal(calls.watchers.length, 0, 'no watcher until the display is turned on');

  calls.binds[0].fn();
  const tap = calls.watchers[0];
  assert.equal(tap.listenOnly, true, 'never delays or swallows a key');
  assert.deepEqual(tap.types, [10]);
  assert.equal(tap.running, true);
  assert.deepEqual(display.getState().lines, ['Showing keys · Super+K hides them']);

  now += 3;
  tap.fn({ keyCode: 11, flags: HYPER, characters: 'B' });
  tap.fn({ keyCode: 4, flags: [], characters: 'h' });
  tap.fn({ keyCode: 34, flags: [], characters: 'i' });
  assert.deepEqual(display.getState().lines, ['Hyper+B · Chrome', 'hi']);
  const canvas = calls.canvases[0];
  assert.equal(canvas.shown, true);
  assert.deepEqual(canvas.elements.slice(1).map(e => e.text), ['Hyper+B · Chrome', 'hi']);

  now += 10;
  calls.timers[calls.timers.length - 1].fn();
  assert.equal(canvas.shown, false, 'hidden once every line has expired');

  assert.equal(display.toggle(), false);
  assert.equal(tap.running, false);
  assert.equal(canvas.destroyed, true);
  assert.equal(display.isShowing(), false);

  display.stop();
  assert.equal(calls.binds[0].destroyed, true);
});

test('a failing chord check leaves nothing bound', () => {
  const { hs, calls } = mockHs();
  const display = createKeyDisplay({ hs, mods: SUPER, key: 'k', checkChord: () => { throw new Error('taken'); } });
  assert.throws(() => display.start(), /taken/);
  assert.equal(calls.binds.length, 0);
});

test('every Help chord has a label; Super+K is listed', () => {
  const all = helpLabels();
  assert.equal(all.get('cmd+ctrl+alt+k'), 'Show keys');
  assert.equal(all.get('cmd+ctrl+alt+t'), 'Browser tabs');
  assert.equal(all.get('cmd+ctrl+left'), 'Window to next screen');
  assert.equal(all.get('f18'), 'Grid Tile');
  assert.equal(all.get('f19'), 'Help');
  for (const [chord, label] of all) assert.ok(label && !/^\S*\+/.test(label), `${chord} → ${label}`);
});
