const test = require('node:test');
const assert = require('node:assert/strict');

// modules/shortcuts-export.js: the Actions grid's "Export shortcuts" card.
const { exportShortcutsHtml } = require('../modules/shortcuts-export.js');

function mockHs({ openOk = true } = {}) {
  const state = { written: '', opened: null, removed: false };
  const file = {
    path: '/tmp/hs2-grid-shortcuts-1',
    write(html) { state.written = html; return true; },
    rename(target) { this.path = target; return true; },
    close: () => true,
    remove() { state.removed = true; return true; },
  };
  return {
    state,
    hs: { fs: { tempFile: () => file }, urlevent: { openURL(url) { state.opened = url; return openOk; } } },
  };
}

test('writes the registered grids as an escaped HTML table and opens it', () => {
  const { hs, state } = mockHs();
  const path = exportShortcutsHtml(hs, [{ modifier: 'hyper', key: 'a', name: 'Actions <Grid>', description: 'x & y' }]);
  assert.equal(path, '/tmp/hs2-grid-shortcuts-1.html');
  assert.equal(state.opened, 'file:///tmp/hs2-grid-shortcuts-1.html');
  assert.match(state.written, /<td>hyper<\/td><td>a<\/td><td>Actions &lt;Grid&gt;<\/td><td>x &amp; y<\/td>/);
});

test('a file that cannot be opened is kept, and the error says where it is', () => {
  const { hs, state } = mockHs({ openOk: false });
  assert.throws(() => exportShortcutsHtml(hs, []), /the file remains at \/tmp\/hs2-grid-shortcuts-1\.html/);
  assert.equal(state.removed, false);
  assert.match(state.written, /No grid shortcuts are currently registered/);
});
