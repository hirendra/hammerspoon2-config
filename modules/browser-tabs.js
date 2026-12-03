'use strict';

// Browser tabs chooser: every open tab in the configured browsers (Chrome and
// Safari by default) in one searchable list. Choosing a row brings that tab and
// its window to the front. Right-click a row to copy its address or a Markdown
// link, or to close the tab.
//
// Browsers that aren't running are skipped and never launched. The tab list is
// cached: Super+T shows the last one at once and swaps in the fresh one, fetched
// from each browser in turn, about a tenth of a second later. Safari is driven
// through its own AppleScript dictionary; any other browser is treated as
// Chromium (Chrome, Brave, Edge, Arc share Chrome's).
//
// Search: every word typed must match the title, address, or browser name, in any
// order. A word can also match fuzzily (its letters in order, e.g. "ntbk" →
// NotebookLM). Matches at a word start or in the domain rank higher, and so does
// each window's active tab.
//
// Importing is inert; createBrowserTabs(...).start() binds the chord.

const SAFARI = 'Safari';

// ── Pure helpers (unit-tested) ────────────────────────────────────────────────────

const isSafari = browser => browser === SAFARI;
const quote = value => `"${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

// Fields and records in tabsScript's answer are split by the ASCII unit and record
// separators, which never appear in a title or an address.
const FIELD = '\x1f', RECORD = '\x1e';

/**
 * AppleScript that lists `browser`'s tabs, one record per tab: window id, window
 * number, tab number, title, address, and whether it is the window's current tab.
 * Returns "" when the browser isn't running, and never launches it. AppleScript,
 * not JXA: JXA starts cold in Hammerspoon's script helper and has taken 18 seconds.
 */
function tabsScript(browser) {
  const safari = isSafari(browser);
  const name = quote(browser);
  return [
    `tell application "System Events" to set isUp to (exists process ${name})`,
    'if not isUp then return ""',
    'set FS to character id 31',
    'set RS to character id 30',
    'set out to {}',
    `tell application ${name}`,
    'repeat with w from 1 to count of windows',
    'try',
    'set win to window w',
    'set wid to id of win',
    `set ts to ${safari ? 'name' : 'title'} of tabs of win`,
    'set us to URL of tabs of win',
    `set cur to ${safari ? 'index of current tab' : 'active tab index'} of win`,
    'repeat with i from 1 to count of ts',
    'set t to item i of ts',
    'if t is missing value then set t to ""',
    'set u to item i of us',
    'if u is missing value then set u to ""',
    'set end of out to (wid as text) & FS & w & FS & i & FS & t & FS & u & FS & ((i = cur) as text)',
    'end repeat',
    'end try', // a window without tabs, e.g. Safari's Settings
    'end repeat',
    'end tell',
    'set AppleScript\'s text item delimiters to RS',
    'return out as text',
  ].join('\n');
}

/** The tab records in tabsScript's answer for `browser`, keeping only well-formed ones. */
function parseTabs(browser, text) {
  if (typeof text !== 'string' || !text) return [];
  return text.split(RECORD).map(record => record.split(FIELD)).filter(f => f.length === 6 && /^\d+$/.test(f[0]) &&
    /^\d+$/.test(f[1]) && /^[1-9]\d*$/.test(f[2])).map(([windowId, window, index, title, url, active]) => ({
    browser, windowId, window: Number(window), index: Number(index), title, url, active: active === 'true' }));
}

/** The host of `url` without "www.", or "" when it has none (e.g. about:blank). */
function hostOf(url) {
  const match = /^[a-z][a-z0-9+.-]*:\/\/([^/?#:]+)/i.exec(url || '');
  return match ? match[1].toLowerCase().replace(/^www\./, '') : '';
}

// Letters of `token` in order within `text`: a score that falls as the gaps grow,
// or 0 when they don't all appear.
function fuzzy(token, text) {
  let at = -1, gaps = 0;
  for (const ch of token) {
    const next = text.indexOf(ch, at + 1);
    if (next < 0) return 0;
    if (at >= 0) gaps += next - at - 1;
    at = next;
  }
  return Math.max(5, 25 - gaps);
}

const wordStart = (text, token) => {
  for (let i = text.indexOf(token); i >= 0; i = text.indexOf(token, i + 1)) {
    if (i === 0 || /[^a-z0-9]/.test(text[i - 1])) return true;
  }
  return false;
};

// How well one typed word matches a tab: 0 is no match.
function tokenScore(token, tab) {
  const title = tab.title.toLowerCase(), url = tab.url.toLowerCase(), host = hostOf(tab.url);
  const browser = tab.browser.toLowerCase();
  if (host.startsWith(token)) return 95;
  if (wordStart(title, token)) return 100;
  if (host.includes(token)) return 85;
  if (title.includes(token)) return 70;
  if (url.includes(token)) return 50;
  if (browser.startsWith(token) || browser.split(/\s+/).some(word => word.startsWith(token))) return 40;
  return Math.max(fuzzy(token, title), fuzzy(token, host) - 5);
}

/**
 * The tabs that match `query`, best first. With no query: each window's active
 * tab first, then the rest, in browser/window/tab order.
 */
function rank(tabs, query) {
  const tokens = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  const scored = [];
  tabs.forEach((tab, order) => {
    let score = tab.active ? 5 : 0;
    for (const token of tokens) {
      const s = tokenScore(token, tab);
      if (!s) return;
      score += s;
    }
    scored.push({ tab, score, order });
  });
  scored.sort((a, b) => b.score - a.score || a.order - b.order);
  return scored.map(item => item.tab);
}

/** The chooser row's second line: domain, browser, and the window when it has more than one. */
function subTextFor(tab, windowsByBrowser) {
  const parts = [hostOf(tab.url) || tab.url, tab.browser === 'Google Chrome' ? 'Chrome' : tab.browser];
  if ((windowsByBrowser[tab.browser] || 0) > 1) parts.push(`window ${tab.window}`);
  return parts.join(' · ');
}

/** AppleScript that makes `tab` its window's current tab and brings the window to the front. */
function activateScript(tab) {
  const select = isSafari(tab.browser)
    ? `set current tab of w to tab ${tab.index} of w`
    : `set active tab index of w to ${tab.index}`;
  return `tell application ${quote(tab.browser)}
set w to window id ${Number(tab.windowId)}
${select}
set index of w to 1
activate
end tell`;
}

/** AppleScript that closes `tab`. */
function closeScript(tab) {
  return `tell application ${quote(tab.browser)} to close tab ${tab.index} of window id ${Number(tab.windowId)}`;
}

const markdownLink = tab => `[${(tab.title || tab.url).replace(/([\[\]])/g, '\\$1')}](${tab.url})`;

// ── Controller ────────────────────────────────────────────────────────────────────

const WARMUP_SECONDS = 3;
const OSA_TIMEOUT_SECONDS = 5;

const CONTEXT_MENU = [
  { title: 'Copy Address', id: 'copyUrl' },
  { title: 'Copy Markdown Link', id: 'copyMarkdown' },
  { type: 'divider' },
  { title: 'Close Tab', id: 'close' },
];

/**
 * @param {object} options
 * @param {object} options.hs
 * @param {string[]} options.mods
 * @param {string} options.key
 * @param {string} [options.chord]  For messages, e.g. "Super+T".
 * @param {Function} [options.checkChord] (mods, key, chord) → throws if the chord is taken.
 * @param {string[]} [options.browsers] Application names, in the order they are listed.
 * @param {object} [options.HSImage] For the browsers' icons.
 */
function createBrowserTabs({ hs = globalThis.hs, mods, key, chord = 'Browser tabs chord', checkChord = () => {},
  browsers = ['Google Chrome', SAFARI], HSImage = globalThis.HSImage, bundleIds = {} } = {}) {
  if (!hs || !hs.hotkey || typeof hs.hotkey.bind !== 'function' || !hs.chooser || typeof hs.chooser.create !== 'function' ||
      !hs.osascript || typeof hs.osascript.applescript !== 'function' || !hs.timer || typeof hs.timer.doAfter !== 'function') {
    throw new TypeError('Browser tabs needs hs.hotkey, hs.chooser, hs.osascript and hs.timer');
  }
  if (!Array.isArray(mods) || typeof key !== 'string' || !key) throw new TypeError('Browser tabs needs mods and key');
  if (!Array.isArray(browsers) || !browsers.length || browsers.some(b => typeof b !== 'string' || !b)) {
    throw new TypeError('Browser tabs needs a list of browser application names');
  }

  const ids = { 'Google Chrome': 'com.google.Chrome', Safari: 'com.apple.Safari', ...bundleIds };
  const icons = new Map();
  const iconFor = browser => {
    if (!icons.has(browser)) {
      let image = null;
      try { image = ids[browser] && HSImage && HSImage.fromAppBundle(ids[browser]) || null; } catch (error) { image = null; }
      icons.set(browser, image);
    }
    return icons.get(browser) || undefined;
  };

  let hotkey = null, chooser = null;
  // `tabs` is the last list fetched. It is kept between opens, so Super+T shows it at
  // once and the fresh list replaces it when it arrives; `pending` is that fetch.
  let tabs = [], status = 'idle', fetchId = 0, pending = null, warmup = null;

  const rowsFor = query => {
    if (status === 'loading' && !tabs.length) return [{ text: 'Loading tabs…', valid: false, contextMenu: false }];
    if (status === 'error' && !tabs.length) return [{ text: 'Could not read the browsers’ tabs', subText: 'See the Hammerspoon console', valid: false, contextMenu: false }];
    if (!tabs.length) return [{ text: `No tabs open in ${browsers.join(' or ')}`, valid: false, contextMenu: false }];
    const windows = {};
    for (const tab of tabs) windows[tab.browser] = Math.max(windows[tab.browser] || 0, tab.window);
    return rank(tabs, query).map(tab => ({ text: tab.title || tab.url || '(untitled)', subText: subTextFor(tab, windows),
      image: iconFor(tab.browser), tab }));
  };

  // One AppleScript at a time. Hammerspoon 2's helper runs requests concurrently,
  // and two finishing together corrupt its memory and crash it (crash reports of
  // 2026-12-03: NSAppleEventDescriptor stringValue on its .execution queue), which
  // fails every request in flight with "XPC.XPCRichError error 1".
  // A request that never answers would hold up every later one, so after
  // OSA_TIMEOUT_SECONDS it is given up on (logged) and the queue moves on.
  let queue = Promise.resolve();
  const osa = source => {
    const next = queue.then(() => new Promise((resolve, reject) => {
      let settled = false;
      const timer = hs.timer.doAfter(OSA_TIMEOUT_SECONDS, () => {
        if (settled) return;
        settled = true;
        reject(new Error(`no answer from AppleScript within ${OSA_TIMEOUT_SECONDS} s`));
      });
      Promise.resolve(hs.osascript.applescript(source)).then(result => {
        if (settled) return;
        settled = true;
        if (timer && typeof timer.stop === 'function') timer.stop();
        resolve(result);
      }, error => {
        if (settled) return;
        settled = true;
        if (timer && typeof timer.stop === 'function') timer.stop();
        reject(error);
      });
    }));
    queue = next.catch(() => {});
    return next;
  };

  // Hammerspoon's AppleScript helper sometimes drops the connection mid-request
  // ("XPC.XPCRichError error 1"); that is worth one retry. Anything else, such as a
  // refused Automation permission, is not.
  const isDroppedConnection = result => /XPC/i.test(String(result && (result.raw || JSON.stringify(result.error || ''))));
  const ask = (browser, retried = false) => osa(tabsScript(browser)).then(result => {
    if (result && result.success) return result;
    if (!retried && isDroppedConnection(result)) return ask(browser, true);
    throw new Error(`AppleScript failed: ${JSON.stringify(result).slice(0, 300)}`);
  });

  // One browser's tabs, or null when it could not be asked (logged).
  const fetchBrowser = browser => ask(browser).then(result => parseTabs(browser, result.result)).catch(error => {
    console.warn(`[Browser tabs] could not list ${browser}'s tabs: ${String(error)}`);
    return null;
  });

  // Asks each browser in turn (see `osa`). A browser that fails keeps its last tabs.
  const refresh = () => {
    const id = ++fetchId;
    if (status !== 'ready') status = 'loading';
    pending = Promise.all(browsers.map(fetchBrowser)).then(lists => {
      if (id !== fetchId) return;
      if (lists.every(list => list === null)) {
        status = 'error';
      } else {
        tabs = lists.flatMap((list, i) => list || tabs.filter(tab => tab.browser === browsers[i]));
        status = 'ready';
      }
      pending = null;
      if (chooser && chooser.isVisible) chooser.refreshChoices();
    });
    return pending;
  };

  // A row chosen from the cached list may name a tab that has since moved. Once the
  // fresh list is in, the same tab is found again by browser and address.
  const current = tab => (pending || Promise.resolve()).then(() =>
    tabs.find(t => t.browser === tab.browser && t.url === tab.url && t.title === tab.title) ||
    tabs.find(t => t.browser === tab.browser && t.url === tab.url) || tab);

  const run = (script, what) => osa(script).then(result => {
    if (!result || !result.success) throw new Error(result && result.error ? JSON.stringify(result.error) : 'no answer');
    return true;
  }).catch(error => { console.warn(`[Browser tabs] could not ${what}: ${String(error)}`); return false; });

  const appFor = browser => {
    if (!hs.application) return null;
    return ids[browser] ? hs.application.matchingBundleID(ids[browser]) : hs.application.matchingName(browser);
  };
  const frontName = () => {
    try { const app = hs.application.frontmost(); return (app && app.name) || 'nothing'; } catch (error) { return 'unknown'; }
  };

  // The AppleScript's `activate` comes from a background helper, which macOS may
  // ignore, and its window order doesn't always cross Spaces. So the window now
  // showing the tab (its title starts with the tab's) is focused from here, and
  // the browser is checked for a short while and brought forward again if it
  // isn't in front, then a warning names the app that is.
  const RETRIES = 3, RETRY_SECONDS = 0.2;
  const bringForward = (tab, attempt = 0) => {
    try {
      const app = appFor(tab.browser);
      if (!app) {
        console.warn(`[Browser tabs] could not find the running ${tab.browser} to bring forward`);
        return;
      }
      if (attempt === 0 || !app.isActive) {
        const win = (app.allWindows || []).find(w => w && typeof w.title === 'string' && tab.title && w.title.startsWith(tab.title));
        if (!(win && win.focus())) app.activate(false);
      }
      if (attempt < RETRIES) hs.timer.doAfter(RETRY_SECONDS, () => bringForward(tab, attempt + 1));
      else if (!app.isActive) console.warn(`[Browser tabs] ${tab.browser} did not come to the front; ${frontName()} is`);
    } catch (error) {
      console.warn(`[Browser tabs] could not bring ${tab.browser} forward: ${String(error)}`);
    }
  };

  const onSelect = choice => {
    const tab = choice && choice.tab;
    if (!tab) {
      if (choice) console.warn(`[Browser tabs] the chosen row carries no tab: ${JSON.stringify(choice).slice(0, 300)}`);
      return;
    }
    console.log(`[Browser tabs] switching to ${tab.browser} window ${tab.window} tab ${tab.index}: ${tab.title}`);
    current(tab).then(fresh => run(activateScript(fresh), `switch to "${fresh.title}"`).then(ok => { if (ok) bringForward(fresh); }));
  };

  const onContextMenuSelect = (choice, item) => {
    const tab = choice && choice.tab;
    if (!tab || !item) return;
    if (item.id === 'copyUrl') hs.pasteboard.writeString(tab.url);
    else if (item.id === 'copyMarkdown') hs.pasteboard.writeString(markdownLink(tab));
    else if (item.id === 'close') current(tab).then(fresh => run(closeScript(fresh), `close "${fresh.title}"`)).then(refresh);
  };

  const show = () => {
    if (!chooser) {
      chooser = hs.chooser.create();
      chooser.placeholder = `Search ${browsers.map(b => (b === 'Google Chrome' ? 'Chrome' : b)).join(' and ')} tabs…`;
      chooser.setChoices(query => rowsFor(query));
      chooser.onSelect = onSelect;
      chooser.contextMenu = CONTEXT_MENU;
      chooser.onContextMenuSelect = onContextMenuSelect;
    }
    if (chooser.isVisible) { chooser.hide(); return; }
    chooser.query = '';
    refresh(); // first, so an empty cache shows "Loading tabs…", not "No tabs"
    chooser.show();
  };

  return {
    start() {
      if (hotkey) return this;
      checkChord(mods, key, chord);
      hotkey = hs.hotkey.bind(mods, key, show);
      if (!hotkey) throw new Error(`Could not bind ${chord}`);
      // Fill the cache shortly after load, so even the first Super+T shows tabs at once.
      warmup = hs.timer.doAfter(WARMUP_SECONDS, () => { warmup = null; refresh(); });
      return this;
    },
    stop() {
      if (hotkey) { hotkey.destroy(); hotkey = null; }
      if (warmup) { warmup.stop(); warmup = null; }
      if (chooser) { chooser.hide(); chooser = null; }
      return this;
    },
    show,
    /** The chooser, once shown: for poking at from `hs2`. */
    get chooser() { return chooser; },
    getState() { return { active: !!hotkey, status, tabCount: tabs.length, browsers: browsers.slice() }; },
  };
}

module.exports = {
  createBrowserTabs, tabsScript, parseTabs, hostOf, rank, subTextFor, activateScript, closeScript, markdownLink,
};
