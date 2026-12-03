'use strict';

// KSheet: Alt+S shows the frontmost application's menu shortcuts, as v1 did.
// Shortcuts come from the accessibility tree; the sheet is an hs.ui.webview window.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const KSHEET = path.join(__dirname, '..', 'Spoons', 'KSheet.spoon2');
const { collectMenuShortcuts, modifierSymbols, keyLabel } = require(path.join(KSHEET, 'lib', 'menu-shortcuts.js'));
const { renderSheet } = require(path.join(KSHEET, 'lib', 'sheet-html.js'));
const { createHotkeyCheatsheet } = require(path.join(KSHEET, 'lib', 'cheatsheet.js'));

// Fake AX element: { role, title, attrs, enabled, kids }.
function el({ role, title = '', attrs = {}, enabled = true, kids = [] }) {
  return {
    role, title, isEnabled: enabled,
    children: () => kids,
    attributeValue: name => (name in attrs ? attrs[name] : null),
  };
}
const item = (title, attrs, extra = {}) => el({ role: 'AXMenuItem', title, attrs, ...extra });
const menu = (...items) => el({ role: 'AXMenu', kids: items });
const barItem = (title, ...items) => el({ role: 'AXMenuBarItem', title, kids: [menu(...items)] });
const menuBar = (...barItems) => el({ role: 'AXMenuBar', kids: barItems });
const cmd = (char, mods = 0) => ({ AXMenuItemCmdChar: char, AXMenuItemCmdModifiers: mods });

test('modifiers render as ⌃⌥⇧⌘, with Command implied unless bit 3 is set', () => {
  assert.equal(modifierSymbols(0), '⌘');
  assert.equal(modifierSymbols(1), '⇧⌘');
  assert.equal(modifierSymbols(2), '⌥⌘');
  assert.equal(modifierSymbols(4), '⌃⌘');
  assert.equal(modifierSymbols(7), '⌃⌥⇧⌘');
  assert.equal(modifierSymbols(8), '');
  assert.equal(modifierSymbols(13), '⌃⇧');
  assert.equal(modifierSymbols(null), '⌘');
});

test('keys come from the glyph, then the character, then the virtual key', () => {
  assert.equal(keyLabel('⎋', 27, 53), '⎋');
  assert.equal(keyLabel('', 23, null), '⌫');
  assert.equal(keyLabel(null, 148, null), 'fn');
  assert.equal(keyLabel('N', null, null), 'N');
  assert.equal(keyLabel(' ', null, null), 'Space');
  assert.equal(keyLabel(String.fromCharCode(0xF704), null, null), 'F1');
  assert.equal(keyLabel(String.fromCharCode(0xF702), null, null), '←');
  assert.equal(keyLabel(String.fromCharCode(0xF8FF), null, null), '', 'unknown private-use keys are dropped');
  assert.equal(keyLabel(null, null, 123), '←');
  assert.equal(keyLabel(null, null, null), '');
});

test('collects shortcuts per menu, including submenus, and skips menus without any', () => {
  const bar = menuBar(
    barItem('File', item('New Window', cmd('N', 1)), item('Open Recent'), item('Close', cmd('W'))),
    barItem('Edit',
      item('Find', {}, { kids: [menu(item('Find…', cmd('F')), item('Find Next', cmd('G')))] }),
      item('Paste and Match Style', cmd('V', 3), { enabled: false })),
    barItem('Help', item('Search')),
  );
  const { menus, truncated } = collectMenuShortcuts(bar);
  assert.equal(truncated, false);
  assert.deepEqual(menus, [
    { title: 'File', items: [
      { title: 'New Window', shortcut: '⇧⌘N', enabled: true },
      { title: 'Close', shortcut: '⌘W', enabled: true },
    ] },
    { title: 'Edit', items: [
      { title: 'Find › Find…', shortcut: '⌘F', enabled: true },
      { title: 'Find › Find Next', shortcut: '⌘G', enabled: true },
      { title: 'Paste and Match Style', shortcut: '⌥⇧⌘V', enabled: false },
    ] },
  ]);
});

test('an element that throws is skipped rather than failing the sheet', () => {
  const broken = item('Broken', {});
  broken.attributeValue = () => { throw new Error('AX timeout'); };
  const bar = menuBar(barItem('File', broken, item('Save', cmd('S'))));
  assert.deepEqual(collectMenuShortcuts(bar).menus[0].items.map(i => i.title), ['Save']);
});

test('very large menus stop at the node or time budget and say so', () => {
  const many = Array.from({ length: 50 }, (_, n) => item(`Item ${n}`, cmd(String(n % 10))));
  const byNodes = collectMenuShortcuts(menuBar(barItem('History', ...many)), { maxNodes: 10 });
  assert.equal(byNodes.truncated, true);
  assert.ok(byNodes.menus[0].items.length < 50);

  let clock = 0;
  const byTime = collectMenuShortcuts(menuBar(barItem('A', item('One', cmd('1'))), barItem('B', item('Two', cmd('2')))),
    { maxMs: 5, now: () => (clock += 3) });
  assert.equal(byTime.truncated, true);
});

test('the sheet escapes menu text and shows the app name', () => {
  const html = renderSheet('Mail <Beta>', { menus: [{ title: 'Edit', items: [
    { title: 'Copy "Link" & <More>', shortcut: '⌘C', enabled: true },
    { title: 'Off', shortcut: '⌘O', enabled: false },
  ] }], truncated: false });
  assert.match(html, /<header>Mail &lt;Beta&gt;<\/header>/);
  assert.match(html, /Copy &quot;Link&quot; &amp; &lt;More&gt;/);
  assert.match(html, /<li class="disabled"><kbd>⌘O<\/kbd>/);
  assert.match(html, /messageHandlers\.ksheet\.postMessage\('close'\)/);
  assert.doesNotMatch(html, /some shortcuts are missing/);
  assert.match(renderSheet('X', { menus: [], truncated: true }), /no menu shortcuts[\s\S]*some shortcuts are missing/);
});

function mockHs({ taken = false, assignable = true, menuBar: bar = menuBar(barItem('File', item('Save', cmd('S')))) } = {}) {
  const state = { bound: [], modalBinds: [], modalActive: false, windows: [], notes: [], activated: 0, handlers: {} };
  const app = { name: 'TextEdit', axElement: () => ({ attributeValue: n => (n === 'AXMenuBar' ? bar : null) }),
    activate: () => { state.activated += 1; } };
  const hs = {
    hotkey: {
      getHotkeys: () => (taken ? [{ mods: ['alt'], key: 'S' }] : []),
      assignable: () => assignable,
      bind: (mods, key, fn) => {
        const handle = { mods, key, fn, enabled: true, isEnabled() { return this.enabled; },
          enable() { this.enabled = true; return true; }, disable() { this.enabled = false; } };
        state.bound.push(handle);
        return handle;
      },
      createModal: () => ({
        bind: (mods, key, fn) => state.modalBinds.push({ mods, key, fn }),
        enter: () => { state.modalActive = true; },
        exit: () => { state.modalActive = false; },
      }),
    },
    application: { frontmost: () => app },
    screen: { main: () => ({ frame: { x: 0, y: 25, w: 2000, h: 1000 } }) },
    notify: { show: (title, message) => state.notes.push(message) },
    ui: {
      webview: () => {
        const wv = { html: null,
          onMessage(name, fn) { state.handlers[name] = fn; return wv; },
          loadHTML(html) { wv.html = html; return wv; } };
        return wv;
      },
      window: frame => {
        const win = { frame, shown: false, destroyed: false, opts: {},
          titled(v) { win.opts.titled = v; return win; },
          level(v) { win.opts.level = v; return win; },
          webview(v) { win.webviewEl = v; return win; },
          show() { win.shown = true; return win; },
          destroy() { win.destroyed = true; } };
        state.windows.push(win);
        return win;
      },
    },
  };
  return { hs, state, app };
}

test('start() binds Alt+S, and refuses a taken or unassignable chord', () => {
  const ok = mockHs();
  createHotkeyCheatsheet({ hs: ok.hs }).start();
  assert.deepEqual(ok.state.bound.map(b => [b.mods, b.key]), [[['alt'], 's']]);

  assert.throws(() => createHotkeyCheatsheet({ hs: mockHs({ taken: true }).hs }).start(), /already registered/);
  assert.throws(() => createHotkeyCheatsheet({ hs: mockHs({ assignable: false }).hs }).start(), /unavailable at the macOS level/);
});

test('Alt+S opens the sheet for the frontmost app; Escape, Q, Alt+S or a click closes it', () => {
  const { hs, state } = mockHs();
  const sheet = createHotkeyCheatsheet({ hs }).start();
  state.bound[0].fn();                                   // Alt+S
  const win = state.windows[0];
  assert.equal(win.shown, true);
  assert.deepEqual(win.opts, { titled: false, level: 'floating' });
  assert.deepEqual(win.frame, { x: 150, y: 150, w: 1700, h: 750 }, "v1's 85% x 75%, centred");
  assert.match(win.webviewEl.html, /<header>TextEdit<\/header>[\s\S]*⌘S[\s\S]*Save/);
  assert.deepEqual(state.modalBinds.map(b => b.key), ['escape', 'q']);
  assert.equal(state.modalActive, true);
  assert.deepEqual(sheet.getState(), { active: true, visible: true });

  state.modalBinds[0].fn();                              // Escape
  assert.equal(win.destroyed, true);
  assert.equal(state.modalActive, false);
  assert.equal(state.activated, 1, 'focus goes back to the app');
  assert.deepEqual(sheet.getState(), { active: true, visible: false });

  state.bound[0].fn();                                   // Alt+S opens…
  state.bound[0].fn();                                   // …and Alt+S closes
  assert.equal(state.windows[1].destroyed, true);

  state.bound[0].fn();
  state.handlers.ksheet('close');                        // click in the page
  assert.equal(state.windows[2].destroyed, true);
  assert.equal(state.modalBinds.length, 2, 'the modal is built once and reused');
});

test('an app whose menus cannot be read gets a notification, not a sheet', () => {
  const { hs, state } = mockHs({ menuBar: null });
  createHotkeyCheatsheet({ hs }).start();
  state.bound[0].fn();
  assert.equal(state.windows.length, 0);
  assert.match(state.notes[0], /Can't read TextEdit's menus/);
});

test('stop() closes the sheet and disables Alt+S; start() re-enables it', () => {
  const { hs, state } = mockHs();
  const sheet = createHotkeyCheatsheet({ hs }).start();
  sheet.show();
  sheet.stop();
  assert.equal(state.windows[0].destroyed, true);
  assert.deepEqual(sheet.getState(), { active: false, visible: false });
  sheet.start();
  assert.equal(state.bound.length, 1, 'the same binding is re-enabled, not bound twice');
  assert.equal(sheet.getState().active, true);
});

test('init.js starts KSheet at load', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'init.js'), 'utf8');
  assert.match(source, /globalThis\.hotkeyCheatsheet = startController\("KSheet", "Alt\+S", \(\) =>\s*requireSpoon\("KSheet"\)\.createController\(\{ hs \}\)\);/);
  const manifest = JSON.parse(fs.readFileSync(path.join(KSHEET, 'spoon.json'), 'utf8'));
  assert.match(manifest.description, /frontmost application's menu-bar keyboard shortcuts/);
});
