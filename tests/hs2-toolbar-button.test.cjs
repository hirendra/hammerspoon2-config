const test = require('node:test');
const assert = require('node:assert/strict');

// modules/toolbar-button.js: click a toolbar button by name, as if by hand.
const { findToolbarButton, clickToolbarButton } = require('../modules/toolbar-button.js');

const el = (role, description, children = [], frame, title) =>
  ({ role, elementDescription: description, title, frame, children: () => children });
const WINDOW = { x: 443, y: 285, w: 2121, h: 1084 };
const BAR = { x: 443, y: 285, w: 2121, h: 52 };

function safari({ toolbarFrame = BAR, instapaperFrame = { x: 880, y: 285, w: 36, h: 52 } } = {}) {
  const instapaper = el('AXButton', 'Instapaper', [], instapaperFrame);
  const toolbar = el('AXToolbar', '', [
    el('AXGroup', 'group', [el('AXButton', 'show sidebar', [], { x: 450, y: 290, w: 30, h: 30 })]),
    el('AXButton', 'AdGuard Mini', [], { x: 916, y: 285, w: 36, h: 52 }),
    instapaper,
    el('AXGroup', 'group', [el('AXButton', 'Reload this page', [], { x: 1500, y: 290, w: 30, h: 30 })]),
  ], toolbarFrame);
  const main = el('AXWindow', '', [el('AXSplitGroup', ''), toolbar], WINDOW);
  return { main, instapaper };
}

// A narrow window: the extensions live in the » menu, which appears when clicked.
function narrowSafari() {
  let open = false;
  const menu = el('AXMenu', '', [
    el('AXMenuItem', null, [], { x: 1227, y: 446, w: 164, h: 24 }, 'Instapaper'),
    el('AXMenuItem', null, [], { x: 1227, y: 470, w: 164, h: 24 }, 'Add to Pinboard'),
  ]);
  const more = { role: 'AXPopUpButton', elementDescription: 'more toolbar items', frame: { x: 1200, y: 290, w: 30, h: 30 },
    children: () => (open ? [menu] : []) };
  const toolbar = el('AXToolbar', '', [el('AXButton', 'Share', [], { x: 1100, y: 290, w: 30, h: 30 }), more], BAR);
  const main = el('AXWindow', '', [toolbar], WINDOW);
  return { main, openMenu: () => { open = true; } };
}

function mockHs(main, { onClick = () => {} } = {}) {
  const events = [];
  const hs = {
    ax: { applicationElement: () => ({ attributeValue: name => (name === 'AXMainWindow' ? main : null) }) },
    eventtap: {
      leftClick: (x, y) => { events.push(['click', x, y]); onClick(x, y); },
      keyStroke: (mods, key) => events.push(['key', key]),
      mouseLocation: () => ({ x: 10, y: 20 }),
      makeMouseEvent: (type, x, y) => ({ post: () => events.push(['move', type, x, y]) }),
    },
    timer: { doAfter: (_s, fn) => fn() },
    screen: { all: () => [{ frame: { x: 0, y: 30, w: 3008, h: 1591 } }] },
  };
  return { hs, events };
}

test('finds a button by its name, wherever it sits in the toolbar', () => {
  const { main, instapaper } = safari();
  assert.equal(findToolbarButton(mockHs(main).hs, {}, 'Instapaper'), instapaper);
  assert.equal(findToolbarButton(mockHs(main).hs, {}, 'Reload this page').elementDescription, 'Reload this page');
  assert.equal(findToolbarButton(mockHs(main).hs, {}, 'Add to Pinboard'), null);
});

test('clicks the centre of the named button, then puts the pointer back', async () => {
  const { main } = safari();
  const { hs, events } = mockHs(main);
  let activated = 0;
  assert.equal(await clickToolbarButton({ hs, app: { activate: () => { activated++; } }, name: 'Instapaper' }), true);
  assert.equal(activated, 1);
  assert.deepEqual(events, [['click', 898, 311], ['move', 5, 10, 20]]);
});

test('a missing button clicks nothing and says why', async () => {
  const { main } = safari();
  const { hs, events } = mockHs(main);
  const notices = [];
  const ok = await clickToolbarButton({ hs, app: { activate() {} }, name: 'Add to Pinboard', appName: 'Safari', onMissing: m => notices.push(m) });
  assert.equal(ok, false);
  assert.deepEqual(events, []);
  assert.match(notices[0], /"Add to Pinboard" isn't in Safari's toolbar\. Is the extension turned on\?/);
});

test('never uses the accessibility press, whose errors are unreliable in Safari', () => {
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'modules', 'toolbar-button.js'), 'utf8');
  assert.doesNotMatch(source, /performAction\(/);
});

test('a button squeezed into the » menu is picked from that menu by name', async () => {
  const { main, openMenu } = narrowSafari();
  const { hs, events } = mockHs(main, { onClick: (x, y) => { if (x === 1215 && y === 305) openMenu(); } });
  assert.equal(await clickToolbarButton({ hs, app: { activate() {} }, name: 'Add to Pinboard' }), true);
  assert.deepEqual(events, [['click', 1215, 305], ['click', 1309, 482], ['move', 5, 10, 20]]);
});

test('a name in neither the toolbar nor the » menu closes the menu and says so', async () => {
  const { main, openMenu } = narrowSafari();
  const { hs, events } = mockHs(main, { onClick: () => openMenu() });
  const notices = [];
  const ok = await clickToolbarButton({ hs, app: { activate() {} }, name: 'Clip to DEVONthink', appName: 'Safari', onMissing: m => notices.push(m) });
  assert.equal(ok, false);
  assert.deepEqual(events.map(e => e[0]), ['click', 'key', 'move']);
  assert.match(notices[0], /isn't in Safari's toolbar or its » menu/);
});

test('a hidden or off-screen toolbar (full screen) clicks nothing', async () => {
  for (const toolbarFrame of [{ x: 443, y: 285, w: 2121, h: 0 }, { x: 443, y: -60, w: 2121, h: 52 }]) {
    const { main } = safari({ toolbarFrame });
    const { hs, events } = mockHs(main);
    const notices = [];
    assert.equal(await clickToolbarButton({ hs, app: { activate() {} }, name: 'Instapaper', appName: 'Safari', onMissing: m => notices.push(m) }), false);
    assert.deepEqual(events, []);
    assert.match(notices[0], /Safari's toolbar isn't visible/);
  }
});

test('a button reported outside its window clicks nothing', async () => {
  const { main } = safari({ instapaperFrame: { x: 3000, y: 285, w: 36, h: 52 } });
  const { hs, events } = mockHs(main);
  const notices = [];
  assert.equal(await clickToolbarButton({ hs, app: { activate() {} }, name: 'Instapaper', appName: 'Safari', onMissing: m => notices.push(m) }), false);
  assert.deepEqual(events, []);
  assert.match(notices[0], /isn't visible on screen/);
});

// Chrome: extension buttons are AXPopUpButtons whose name has a second line that
// changes per site; the puzzle-piece "Extensions" button opens a separate window.
function chrome({ pinned = true } = {}) {
  let open = false;
  const obsidian = el('AXPopUpButton', 'Obsidian Web Clipper\nHas access to this site', [], { x: 2200, y: 278, w: 34, h: 34 });
  const extensions = el('AXPopUpButton', 'Extensions', [], { x: 2304, y: 278, w: 34, h: 34 });
  const inner = el('AXToolbar', '', [el('AXButton', 'Tab groups', [], { x: 500, y: 240, w: 30, h: 30 })], { x: 443, y: 240, w: 2121, h: 30 });
  const toolbar = el('AXToolbar', '', [el('AXButton', 'Back', [], { x: 450, y: 278, w: 34, h: 34 }),
    el('AXGroup', '', pinned ? [obsidian, extensions] : [extensions]), inner], BAR);
  const main = el('AXWindow', '', [el('AXGroup', '', [toolbar])], WINDOW);
  const popup = el('AXWindow', '', [el('AXGroup', '', [el('AXGroup', '', [
    el('AXButton', 'Obsidian Web Clipper', [], { x: 2000, y: 400, w: 200, h: 30 }),
    el('AXButton', 'Unpin Obsidian Web Clipper', [], { x: 2210, y: 400, w: 30, h: 30 }),
  ])])]);
  const app = { role: 'AXApplication', attributeValue: n => (n === 'AXMainWindow' ? main : null), children: () => (open ? [main, popup] : [main]) };
  return { main, app, openPopup: () => { open = true; } };
}

test('Chrome: a pinned extension is clicked by the first line of its name', async () => {
  const { main, app } = chrome();
  const { hs, events } = mockHs(main);
  hs.ax.applicationElement = () => app;
  assert.equal(await clickToolbarButton({ hs, app: { activate() {} }, name: 'Obsidian Web Clipper' }), true);
  assert.deepEqual(events, [['click', 2217, 295], ['move', 5, 10, 20]]);
});

test('Chrome: an unpinned extension is picked from the Extensions menu, not its Unpin button', async () => {
  const { main, app, openPopup } = chrome({ pinned: false });
  const { hs, events } = mockHs(main, { onClick: (x, y) => { if (x === 2321 && y === 295) openPopup(); } });
  hs.ax.applicationElement = () => app;
  assert.equal(await clickToolbarButton({ hs, app: { activate() {} }, name: 'Obsidian Web Clipper' }), true);
  assert.deepEqual(events, [['click', 2321, 295], ['click', 2100, 415], ['move', 5, 10, 20]]);
});
