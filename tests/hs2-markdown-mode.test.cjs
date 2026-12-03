const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// grids/markdown.js: Alt+M formats the selected text, as in Hammerspoon 1.
function harness({ selection = 'hello' } = {}) {
  const state = { pasted: [], keys: [], notices: [], hotkeys: [], gridShown: 0, activated: 0 };
  let changeCount = 0;
  let clipboard = '';
  const hs = {
    application: { frontmost: () => ({ activate: () => { state.activated++; } }) },
    pasteboard: {
      get changeCount() { return changeCount; },
      readString: () => clipboard,
      writeString: text => { clipboard = text; state.pasted.push(text); return true; },
    },
    eventtap: { keyStroke: (mods, key) => {
      state.keys.push([...mods, key].join('+'));
      if (key === 'c' && selection) { clipboard = selection; changeCount++; }
    } },
    timer: { doAfter: (_s, fn) => fn() },
    hotkey: { create: (mods, key, fn) => { const h = { mods, key, fn, enable: () => true, disable() { h.enabled = false; } }; state.hotkeys.push(h); return h; } },
    notify: { show: (_t, m) => state.notices.push(m) },
  };
  let actions = null;
  const GridCraft = {
    Action: { new: spec => spec },
    Grid: { new: (_m, _k, rows) => { actions = rows.flat(); return { start: () => { state.gridShown++; }, stop() {} }; } },
  };
  const gridConfig = { createGridConfig: () => ({}) };
  const { createMarkdownUtility } = require('../grids/markdown.js');
  const utility = createMarkdownUtility({ GridCraft, gridConfig, hs });
  return { utility, state, pick: key => actions.find(a => a.key === key).handler() };
}

test('start() binds Alt+M; selecting bold pastes **text** back', () => {
  const h = harness();
  h.utility.start();
  assert.deepEqual(h.state.hotkeys.map(k => [k.mods, k.key]), [[['alt'], 'm']]);
  assert.deepEqual(h.utility.getState(), { active: true });
  h.state.hotkeys[0].fn();
  assert.equal(h.state.gridShown, 1);
  h.pick('b');
  assert.deepEqual(h.state.pasted, ['**hello**']);
  assert.deepEqual(h.state.keys, ['cmd+c', 'cmd+v']);
});

test('with nothing selected, it says so and shows no grid', () => {
  const h = harness({ selection: '' });
  h.utility.start();
  h.state.hotkeys[0].fn();
  assert.equal(h.state.gridShown, 0);
  assert.deepEqual(h.state.notices, ['No text selected']);
});

test('init.js starts Markdown mode at load behind the Alt+M chord check', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'init.js'), 'utf8');
  assert.match(source, /globalThis\.markdownMode = startController\("Markdown mode", "Alt\+M", \(\) => \{\s*assertChordFree\(\["alt"\], "m", "Alt\+M"\);\s*return globalThis\.gridFactories\.markdown\(/);
});
