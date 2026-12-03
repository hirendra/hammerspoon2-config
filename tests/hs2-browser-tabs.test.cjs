'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const bt = require('../modules/browser-tabs.js');

const tab = (title, url, extra = {}) => ({ browser: 'Google Chrome', windowId: '11', window: 1, index: 1, title, url, active: false, ...extra });
const TABS = [
  tab('Inbox (3) - Gmail', 'https://mail.google.com/mail/u/0/#inbox', { index: 1 }),
  tab('Pull requests · cmsj/Hammerspoon2', 'https://github.com/cmsj/Hammerspoon2/pulls', { index: 2 }),
  tab('NotebookLM', 'https://notebooklm.google.com/', { index: 3 }),
  tab('Apple', 'https://www.apple.com/', { browser: 'Safari', windowId: '22', index: 1, active: true }),
  tab('Weather forecast', 'https://example.org/weather', { browser: 'Safari', windowId: '22', index: 2 }),
];
const titles = list => list.map(t => t.title);

test('with no query, active tabs come first, then the rest in order', () => {
  assert.deepEqual(titles(bt.rank(TABS, '')), ['Apple', 'Inbox (3) - Gmail', 'Pull requests · cmsj/Hammerspoon2', 'NotebookLM', 'Weather forecast']);
});

test('every word must match, in any order', () => {
  assert.deepEqual(titles(bt.rank(TABS, 'hammerspoon pull')), ['Pull requests · cmsj/Hammerspoon2']);
  assert.deepEqual(titles(bt.rank(TABS, 'pull gmail')), []);
});

test('fuzzy: letters in order still match', () => {
  assert.deepEqual(titles(bt.rank(TABS, 'ntbk')), ['NotebookLM']);
});

test('domain and word-start matches rank above matches mid-word or in the path', () => {
  // "git" starts github.com's host; nothing else has it.
  assert.equal(bt.rank(TABS, 'git')[0].title, 'Pull requests · cmsj/Hammerspoon2');
  // "mail" starts the Gmail host and is in its path; "weather" only in the other's.
  assert.equal(bt.rank(TABS, 'mail')[0].title, 'Inbox (3) - Gmail');
});

test('typing a browser name narrows to that browser', () => {
  assert.deepEqual(titles(bt.rank(TABS, 'safari')), ['Apple', 'Weather forecast']);
  assert.deepEqual(titles(bt.rank(TABS, 'chrome weather')), []);
});

test('hostOf drops www and handles addresses with no host', () => {
  assert.equal(bt.hostOf('https://www.apple.com/mac'), 'apple.com');
  assert.equal(bt.hostOf('about:blank'), '');
  assert.equal(bt.hostOf('chrome://whats-new/'), 'whats-new');
});

// tabsScript's answer: records split by RS (0x1e), fields by US (0x1f).
const record = t => [t.windowId, t.window, t.index, t.title, t.url, String(!!t.active)].join('\x1f');
const answer = list => list.map(record).join('\x1e');

test('parseTabs reads the AppleScript answer and rejects malformed records', () => {
  const good = { browser: 'Safari', windowId: '22', window: 1, index: 2, title: 'a · b', url: 'https://x.y/?q=1', active: true };
  const text = [record(good), record({ ...good, windowId: '1; do shell script "x"' }), record({ ...good, index: 0 }), 'junk'].join('\x1e');
  assert.deepEqual(bt.parseTabs('Safari', text), [good]);
  assert.deepEqual(bt.parseTabs('Safari', ''), []);
  assert.deepEqual(bt.parseTabs('Safari', null), []);
});

test('tabsScript is AppleScript for one browser, never launches it, and survives a window without tabs', () => {
  const chrome = bt.tabsScript('Google Chrome');
  assert.match(chrome, /exists process "Google Chrome"/);
  assert.match(chrome, /if not isUp then return ""/);
  assert.match(chrome, /title of tabs of win/);
  assert.match(chrome, /active tab index of win/);
  assert.match(chrome, /^try$/m);
  const safari = bt.tabsScript('Safari');
  assert.match(safari, /name of tabs of win/);
  assert.match(safari, /index of current tab of win/);
  assert.doesNotMatch(chrome + safari, /Application\(/, 'no JXA: it starts cold and has taken 18 s');
});

test('the scripts address the tab by window id and index, Safari and Chromium each in their own terms', () => {
  const chrome = bt.activateScript(TABS[1]);
  assert.match(chrome, /tell application "Google Chrome"/);
  assert.match(chrome, /set w to window id 11/);
  assert.match(chrome, /set active tab index of w to 2/);
  const safari = bt.activateScript(TABS[4]);
  assert.match(safari, /set current tab of w to tab 2 of w/);
  assert.equal(bt.closeScript(TABS[4]), 'tell application "Safari" to close tab 2 of window id 22');
});

test('markdownLink escapes brackets in the title', () => {
  assert.equal(bt.markdownLink(tab('a [b] c', 'https://x.y/')), '[a \\[b\\] c](https://x.y/)');
});

test('subText names the window only when a browser has several', () => {
  assert.equal(bt.subTextFor(TABS[0], { 'Google Chrome': 1 }), 'mail.google.com · Chrome');
  assert.equal(bt.subTextFor({ ...TABS[4], window: 2 }, { Safari: 2 }), 'example.org · Safari · window 2');
});

function mockHs({ tabs = TABS, success = true } = {}) {
  const calls = { applescript: [], bound: [], pasteboard: [], lists: 0, later: [] };
  const state = { tabs };
  const chooser = { isVisible: false, refreshes: 0,
    setChoices(fn) { this.choices = fn; return this; }, show() { this.isVisible = true; return this; },
    hide() { this.isVisible = false; return this; }, refreshChoices() { this.refreshes += 1; return this; } };
  const hs = {
    hotkey: { bind(mods, key, fn) { calls.bound.push([mods, key]); calls.press = fn; return { destroy() {} }; } },
    chooser: { create: () => chooser },
    osascript: {
      applescript: src => {
        calls.inFlight = (calls.inFlight || 0) + 1;
        calls.maxInFlight = Math.max(calls.maxInFlight || 0, calls.inFlight);
        const done = value => new Promise(resolve => setImmediate(() => { calls.inFlight -= 1; resolve(value); }));
        const listing = /exists process "([^"]+)"/.exec(src);
        if (listing) {
          calls.lists += 1;
          if (!success) return done({ success: false, error: { message: 'denied' } });
          return done({ success: true, result: answer(state.tabs.filter(t => t.browser === listing[1])) });
        }
        calls.applescript.push(src);
        return done({ success: true, result: '' });
      },
    },
    pasteboard: { writeString: s => calls.pasteboard.push(s) },
    application: { matchingBundleID: () => null, matchingName: () => null, frontmost: () => ({ name: 'cmux' }) },
    // Short delays (the bring-forward retries) run at once; the start-up warm-up is held
    // in calls.later for the test to run.
    // Short delays (the bring-forward retries) run at once; longer ones (the start-up
    // warm-up, the AppleScript time limit) are held in calls.later for the test to run.
    timer: { doAfter: (seconds, fn) => { const entry = { fn, seconds, stopped: false, stop() { entry.stopped = true; } };
      if (seconds >= 1) calls.later.push(entry); else fn(); return entry; } },
  };
  return { hs, chooser, calls, state };
}
// Lets queued work finish: each mocked AppleScript answers on a later tick, one at a time.
const settle = async () => { for (let i = 0; i < 10; i += 1) await new Promise(resolve => setImmediate(resolve)); };

test('the chord opens the chooser at once, then fills it with the tabs', async () => {
  const { hs, chooser, calls } = mockHs();
  const checked = [];
  const ctl = bt.createBrowserTabs({ hs, mods: ['cmd', 'ctrl', 'alt'], key: 't', chord: 'Super+T', checkChord: (...a) => checked.push(a), HSImage: null }).start();
  assert.deepEqual(checked, [[['cmd', 'ctrl', 'alt'], 't', 'Super+T']]);
  assert.deepEqual(calls.bound, [[['cmd', 'ctrl', 'alt'], 't']]);
  calls.press();
  assert.equal(chooser.isVisible, true);
  assert.equal(chooser.choices('')[0].text, 'Loading tabs…');
  await settle();
  assert.equal(chooser.refreshes, 1);
  assert.equal(chooser.choices('').length, TABS.length);
  assert.equal(ctl.getState().tabCount, TABS.length);

  chooser.onSelect(chooser.choices('notebook')[0]);
  await settle();
  assert.match(calls.applescript.at(-1), /set active tab index of w to 3/);
  chooser.onSelect(null); // Escape does nothing
  assert.equal(calls.applescript.length, 1);

  const row = chooser.choices('apple')[0];
  chooser.onContextMenuSelect(row, { id: 'copyMarkdown' });
  assert.deepEqual(calls.pasteboard, ['[Apple](https://www.apple.com/)']);
  chooser.onContextMenuSelect(row, { id: 'close' });
  await settle(); await settle();
  assert.equal(calls.applescript.at(-1), 'tell application "Safari" to close tab 1 of window id 22');
});

test('a failed tab listing shows a message rather than an empty list', async () => {
  const { hs, chooser, calls } = mockHs({ success: false });
  const warn = console.warn; console.warn = () => {};
  try {
    bt.createBrowserTabs({ hs, mods: ['cmd'], key: 't', HSImage: null }).start();
    calls.press();
    await settle();
  } finally { console.warn = warn; }
  const rows = chooser.choices('');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].valid, false);
  assert.match(rows[0].text, /Could not read/);
});

test('pressing the chord again while open closes the chooser', () => {
  const { hs, chooser, calls } = mockHs();
  bt.createBrowserTabs({ hs, mods: ['cmd'], key: 't', HSImage: null }).start();
  calls.press();
  calls.press();
  assert.equal(chooser.isVisible, false);
});

test('after switching, the browser is brought forward again until it is in front', async () => {
  const { hs, chooser, calls } = mockHs();
  // macOS ignores the first two requests; the third sticks.
  const app = { isActive: false, focusCalls: 0, activateCalls: 0,
    get allWindows() { return [{ title: 'NotebookLM - Google Chrome - Me', focus: () => { app.focusCalls += 1; if (app.focusCalls >= 3) app.isActive = true; return true; } }]; },
    activate() { app.activateCalls += 1; return true; } };
  hs.application.matchingBundleID = id => (id === 'com.google.Chrome' ? app : null);
  bt.createBrowserTabs({ hs, mods: ['cmd'], key: 't', HSImage: null }).start();
  calls.press();
  await settle();
  chooser.onSelect(chooser.choices('notebook')[0]);
  await settle(); await settle();
  assert.equal(app.isActive, true);
  assert.equal(app.focusCalls, 3, 'focused at once, then again while it was still not in front');
  assert.equal(app.activateCalls, 0, 'the window was found, so the app is not activated separately');
});

test('a browser that never comes forward is reported, naming the app in front', async () => {
  const { hs, chooser, calls } = mockHs();
  const app = { isActive: false, allWindows: [], activate: () => true };
  hs.application.matchingBundleID = () => app;
  const warnings = []; const warn = console.warn; console.warn = m => warnings.push(m);
  try {
    bt.createBrowserTabs({ hs, mods: ['cmd'], key: 't', HSImage: null }).start();
    calls.press();
    await settle();
    chooser.onSelect(chooser.choices('apple')[0]);
    await settle(); await settle();
  } finally { console.warn = warn; }
  assert.deepEqual(warnings, ['[Browser tabs] Safari did not come to the front; cmux is']);
});

test('the tab list is warmed up after start, and shown at once from the cache on the next open', async () => {
  const { hs, chooser, calls, state } = mockHs();
  bt.createBrowserTabs({ hs, mods: ['cmd'], key: 't', HSImage: null }).start();
  assert.equal(calls.later.filter(e => e.seconds === 3).length, 1, 'a warm-up fetch is scheduled');
  calls.later.find(e => e.seconds === 3).fn();
  await settle();
  // A tab opened since: the cached list shows at once, then the fresh one replaces it.
  state.tabs = [...TABS, tab('Fresh tab', 'https://fresh.example/', { index: 4 })];
  calls.press();
  assert.equal(chooser.choices('').length, TABS.length, 'no "Loading tabs…": the cache shows straight away');
  await settle();
  assert.equal(chooser.choices('').length, TABS.length + 1);
});

test('a row picked from the cache switches to where that tab is now', async () => {
  const { hs, chooser, calls, state } = mockHs();
  bt.createBrowserTabs({ hs, mods: ['cmd'], key: 't', HSImage: null }).start();
  calls.later.find(e => e.seconds === 3).fn();
  await settle();
  // NotebookLM moved from tab 3 to tab 1 since the cache was filled.
  state.tabs = [tab('NotebookLM', 'https://notebooklm.google.com/', { index: 1 }), ...TABS.filter(t => t.title !== 'NotebookLM')];
  calls.press();
  chooser.onSelect(chooser.choices('notebook')[0]); // picked before the fresh list arrived
  await settle(); await settle(); await settle();
  assert.match(calls.applescript.at(-1), /set active tab index of w to 1/);
});

test('a browser that fails keeps its last tabs; the others still update', async () => {
  const { hs, chooser, calls } = mockHs();
  bt.createBrowserTabs({ hs, mods: ['cmd'], key: 't', HSImage: null }).start();
  calls.later.find(e => e.seconds === 3).fn();
  await settle();
  const listing = hs.osascript.applescript;
  hs.osascript.applescript = src => (/exists process "Safari"/.test(src) ? Promise.resolve({ success: false, error: 'busy' }) : listing(src));
  const warn = console.warn; console.warn = () => {};
  try { calls.press(); await settle(); await settle(); } finally { console.warn = warn; }
  assert.deepEqual(chooser.choices('safari').map(r => r.text), ['Apple', 'Weather forecast']);
});

test('a dropped connection to the AppleScript helper is retried once; other failures are not', async () => {
  const { hs, chooser, calls } = mockHs();
  const listing = hs.osascript.applescript;
  const seen = { 'Google Chrome': 0, Safari: 0 };
  hs.osascript.applescript = src => {
    const b = /exists process "([^"]+)"/.exec(src);
    if (b) {
      seen[b[1]] += 1;
      if (seen[b[1]] === 1) return Promise.resolve({ success: false, result: null,
        raw: b[1] === 'Safari' ? 'The operation couldn’t be completed. (XPC.XPCRichError error 1.)' : 'Not authorized to send Apple events to Google Chrome.' });
    }
    return listing(src);
  };
  const warnings = []; const warn = console.warn; console.warn = m => warnings.push(m);
  try {
    bt.createBrowserTabs({ hs, mods: ['cmd'], key: 't', HSImage: null }).start();
    calls.press();
    await settle(); await settle(); await settle();
  } finally { console.warn = warn; }
  assert.deepEqual(seen, { 'Google Chrome': 1, Safari: 2 });
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /Google Chrome's tabs: .*Not authorized/);
  assert.deepEqual(chooser.choices('').map(r => r.tab.browser), ['Safari', 'Safari']);
});

test('never two AppleScripts at once: Hammerspoon 2 helper crashes on concurrent requests', async () => {
  const { hs, chooser, calls } = mockHs();
  bt.createBrowserTabs({ hs, mods: ['cmd'], key: 't', HSImage: null }).start();
  calls.press();
  chooser.onSelect({ tab: TABS[0] }); // a switch queued behind the listing
  for (let i = 0; i < 12; i += 1) await settle();
  assert.equal(calls.lists, 2);
  assert.equal(calls.applescript.length, 1);
  assert.equal(calls.maxInFlight, 1);
});

test('an AppleScript that never answers is given up on, and later requests still run', async () => {
  const { hs, chooser, calls } = mockHs();
  const listing = hs.osascript.applescript;
  let hung = 0;
  hs.osascript.applescript = src => (/exists process "Google Chrome"/.test(src) && hung++ === 0 ? new Promise(() => {}) : listing(src));
  const warnings = []; const warn = console.warn; console.warn = m => warnings.push(m);
  try {
    bt.createBrowserTabs({ hs, mods: ['cmd'], key: 't', HSImage: null }).start();
    calls.press();
    await settle();
    const limit = calls.later.find(e => e.seconds === 5 && !e.stopped);
    assert.ok(limit, 'the hung request has a time limit running');
    limit.fn();
    await settle();
  } finally { console.warn = warn; }
  assert.match(warnings.join('\n'), /Google Chrome's tabs: .*no answer from AppleScript within 5 s/);
  assert.deepEqual(chooser.choices('').map(r => r.tab.browser), ['Safari', 'Safari'], 'Safari was still asked');
  chooser.onSelect({ tab: TABS[0] });
  await settle();
  assert.equal(calls.applescript.length, 1, 'and a switch after it runs too');
});
