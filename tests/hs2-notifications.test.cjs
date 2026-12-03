'use strict';

// modules/notifications.js: Hyper+` dismisses every notification on screen through
// Notification Center's Accessibility tree. The tree here has the shape captured from a
// real Mac: a window holding banners, alerts and stacks, plus a neighbouring Tips window.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createNotificationClearer, findNotifications, dismissAction, BUNDLE_ID } = require('../modules/notifications.js');

const HYPER = ['cmd', 'shift', 'ctrl', 'alt'];
const CLOSE = 'Name:Close\nTarget:0x0\nSelector:(null)';
const CLEAR_ALL = 'Name:Clear All\nTarget:0x0\nSelector:(null)';
const SHOW = 'Name:Show Details\nTarget:0x0\nSelector:(null)';
const ACCEPT = 'Name:Accept\nTarget:0x0\nSelector:(null)';

/** A fake AX element. Performing its dismiss action removes it from its parent, like the real thing. */
function node(role, { subrole = null, description = null, actions = [], children = [], onPerform } = {}) {
  const element = {
    role, subrole, elementDescription: description, parent: null, performed: [],
    children: () => element._children,
    actionNames: () => actions,
    performAction(name) {
      element.performed.push(name);
      if (!actions.includes(name)) return false;
      if (onPerform) return onPerform(element, name);
      if (/^Name:(Close|Clear All)/.test(name) && element.parent) element.parent._children = element.parent._children.filter(child => child !== element);
      return true;
    },
    _children: children,
  };
  children.forEach(child => { child.parent = element; });
  return element;
}

const banner = (text, extra = {}) => node('AXGroup', { subrole: 'AXNotificationCenterBanner', description: text, actions: ['AXPress', SHOW, CLOSE], ...extra });
const alert = text => node('AXGroup', { subrole: 'AXNotificationCenterAlert', description: text, actions: ['AXPress', SHOW, CLOSE] });
const stack = (text, extra = {}) => node('AXGroup', { subrole: 'AXNotificationCenterAlertStack', description: text, actions: ['AXPress', SHOW, ACCEPT, CLEAR_ALL], ...extra });

/** The tree: app > window > hosting group > group > scroll area > group > notifications, plus a Tips window. */
function tree(notifications) {
  const holder = node('AXGroup', { children: notifications });
  const scroll = node('AXScrollArea', { children: [holder] });
  const inner = node('AXGroup', { children: [scroll] });
  const hosting = node('AXGroup', { children: [inner] });
  const win = node('AXWindow', { subrole: 'AXSystemDialog', children: [hosting] });
  const tips = node('AXWindow', { subrole: 'AXUnknown', children: [node('AXGroup', { actions: ['AXShowMenu', CLOSE], description: 'Tips', children: [node('AXUnknown', { description: 'In the Photos app, a photo has been extended.' })] })] });
  return { app: node('AXApplication', { children: [win, tips] }), holder, tips };
}

function harness({ notifications = [], running = true, ...options } = {}) {
  const t = tree(notifications);
  const bound = [];
  const timers = [];
  const hs = {
    application: { runningApplications: () => (running ? [{ bundleID: 'com.apple.dock' }, { bundleID: BUNDLE_ID, name: 'Notification Center' }] : [{ bundleID: 'com.apple.dock' }]) },
    ax: { applicationElement: app => (app.bundleID === BUNDLE_ID ? t.app : null) },
    timer: { doAfter: (seconds, fn) => { timers.push(seconds); setImmediate(fn); return { stop() {} }; } },
    hotkey: { bind: (mods, key, fn) => { const hotkey = { mods, key, fn, destroyed: false, destroy() { this.destroyed = true; } }; bound.push(hotkey); return hotkey; } },
  };
  const clearer = createNotificationClearer({ hs, mods: HYPER, key: '`', chord: 'Hyper+`', ...options });
  return { clearer, hs, bound, timers, ...t };
}

const quiet = async fn => { const warn = console.warn; const lines = []; console.warn = line => lines.push(line); try { return { value: await fn(), lines }; } finally { console.warn = warn; } };

// ── finding and choosing the action ─────────────────────────────────────────────

test('findNotifications picks banners, alerts and stacks by subrole, and ignores the Tips window', () => {
  const b = banner('Hammerspoon 2, probe'); const a = alert('Disk Not Ejected Properly'); const s = stack('Fantastical Helper, Rough Cut pricing');
  const { app } = tree([s, a, b]);
  assert.deepEqual(findNotifications(app, 8), [s, a, b]);
  assert.deepEqual(findNotifications(app, 2), [], 'the depth limit stops the walk');
  assert.deepEqual(findNotifications(null, 8), []);
});

test('a notification found is not searched inside, and a failing children() is survived', () => {
  const inner = banner('inside');
  const outer = banner('outer', { children: [inner] });
  assert.deepEqual(findNotifications(node('AXGroup', { children: [outer] }), 8), [outer]);
  const broken = node('AXGroup'); broken.children = () => { throw new Error('AX went away'); };
  assert.deepEqual(findNotifications(broken, 8), []);
});

test('dismissAction: Clear All for a stack, Close for a banner or alert, never Accept or Show Details', () => {
  assert.equal(dismissAction(stack('s')), CLEAR_ALL);
  assert.equal(dismissAction(banner('b')), CLOSE);
  assert.equal(dismissAction(alert('a')), CLOSE);
  assert.equal(dismissAction(node('AXGroup', { subrole: 'AXNotificationCenterBanner', actions: ['AXPress', SHOW] })), null, 'no dismiss action offered');
  const throwing = node('AXGroup'); throwing.actionNames = () => { throw new Error('gone'); };
  assert.equal(dismissAction(throwing), null);
});

// ── clearing ────────────────────────────────────────────────────────────────────

test('clears a banner, an alert and a stack with the right action, and touches nothing else', async () => {
  const b = banner('Hammerspoon 2, probe'); const a = alert('Disk Not Ejected Properly'); const s = stack('Fantastical Helper, Rough Cut pricing');
  const h = harness({ notifications: [s, a, b] });
  const result = await h.clearer.clear();
  assert.deepEqual([result.cleared, result.failed], [3, 0]);
  assert.deepEqual(s.performed, [CLEAR_ALL]);
  assert.deepEqual(a.performed, [CLOSE]);
  assert.deepEqual(b.performed, [CLOSE]);
  assert.equal(h.holder._children.length, 0);
  assert.deepEqual(h.tips.performed, [], 'the Tips window is left alone');
  for (const element of [s, a, b]) assert.ok(!element.performed.some(name => /Accept|Show Details/.test(name)), 'only Close and Clear All are ever pressed');
});

test('it scans again so a notification revealed behind another is cleared too', async () => {
  const hidden = banner('revealed second');
  const first = banner('first', { onPerform: (element) => { element.parent._children = [hidden]; hidden.parent = element.parent; return true; } });
  const h = harness({ notifications: [first] });
  const result = await h.clearer.clear();
  assert.equal(result.cleared, 2);
  assert.equal(result.passes, 2);
  assert.equal(h.holder._children.length, 0);
  assert.deepEqual(h.timers, [0.3, 0.3], 'it waits after each pass that cleared something, to see what that revealed');
});

test('nothing on screen: no pass, nothing pressed, nothing posted', async () => {
  const h = harness({ notifications: [] });
  const { value, lines } = await quiet(() => h.clearer.clear());
  assert.deepEqual(value, { cleared: 0, failed: 0, passes: 0 });
  assert.deepEqual(lines, []);
});

test('Notification Center not running warns and clears nothing', async () => {
  const h = harness({ notifications: [banner('b')], running: false });
  const { value, lines } = await quiet(() => h.clearer.clear());
  assert.equal(value.cleared, 0);
  assert.ok(lines.some(line => /not running/.test(line)));
});

test('a notification that refuses to go is counted, logged, and does not loop forever', async () => {
  const stubborn = banner('stuck', { onPerform: () => false });
  const h = harness({ notifications: [stubborn] });
  const { value, lines } = await quiet(() => h.clearer.clear());
  assert.deepEqual([value.cleared, value.failed], [0, 1]);
  assert.equal(stubborn.performed.length, 1, 'tried once, then stopped');
  assert.ok(lines.some(line => /could not be dismissed/.test(line)));
});

test('a throwing performAction is a failure, not a crash; the others are still cleared', async () => {
  const bad = banner('bad', { onPerform: () => { throw new Error('AX error'); } });
  const good = banner('good');
  const h = harness({ notifications: [bad, good] });
  const { value } = await quiet(() => h.clearer.clear());
  assert.deepEqual([value.cleared, value.failed], [1, 1]);
});

test('the pass limit stops a screen that keeps refilling, and what is left is reported', async () => {
  // Each dismissal immediately puts a fresh banner in its place.
  const refilling = () => {
    const fresh = () => banner('endless', { onPerform: (element) => { const next = fresh(); next.parent = element.parent; element.parent._children = [next]; return true; } });
    return fresh();
  };
  const h = harness({ notifications: [refilling()], passes: 3 });
  const { value, lines } = await quiet(() => h.clearer.clear());
  assert.deepEqual([value.passes, value.cleared, value.failed], [3, 3, 1]);
  assert.ok(lines.some(line => /1 notification\(s\) could not be dismissed/.test(line)));
});

test('a second press while one is running shares it', async () => {
  const h = harness({ notifications: [banner('b')] });
  const first = h.clearer.clear();
  assert.equal(h.clearer.clear(), first);
  await first;
  assert.equal(h.clearer.getState().clearing, false);
});

test('match narrows what is cleared, for testing against a live screen without touching real notifications', async () => {
  const mine = banner('AX probe test'); const theirs = banner('Their real notification'); const stackOfTheirs = stack('Their stack');
  const h = harness({ notifications: [theirs, mine, stackOfTheirs], match: /AX probe/ });
  const result = await h.clearer.clear();
  assert.equal(result.cleared, 1);
  assert.deepEqual([theirs.performed, stackOfTheirs.performed], [[], []]);
});

// ── the chord ───────────────────────────────────────────────────────────────────

test('creating it is inert; start() checks the chord and binds Hyper+`', () => {
  const checked = [];
  const h = harness({ checkChord: (...args) => checked.push(args) });
  assert.equal(h.bound.length, 0);
  h.clearer.start();
  assert.deepEqual(checked, [[HYPER, '`', 'Hyper+`']]);
  assert.deepEqual([h.bound[0].mods, h.bound[0].key], [HYPER, '`']);
  h.clearer.start();
  assert.equal(h.bound.length, 1, 'a second start() binds nothing more');
  h.clearer.stop();
  assert.equal(h.bound[0].destroyed, true);
});

test('a taken chord throws from start() and binds nothing', () => {
  const h = harness({ checkChord: () => { throw new Error('Hyper+` is already registered'); } });
  assert.throws(() => h.clearer.start(), /already registered/);
  assert.equal(h.bound.length, 0);
});

test('pressing the chord clears, and a failure inside never escapes the hotkey handler', async () => {
  const b = banner('b');
  const h = harness({ notifications: [b] });
  h.clearer.start();
  h.bound[0].fn();
  await new Promise(resolve => setImmediate(resolve)); await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(b.performed, [CLOSE]);
  const broken = harness({ notifications: [b] });
  broken.hs.application.runningApplications = () => { throw new Error('app list failed'); };
  broken.clearer.start();
  const { lines } = await quiet(async () => { assert.doesNotThrow(() => broken.bound[0].fn()); await new Promise(resolve => setImmediate(resolve)); await new Promise(resolve => setImmediate(resolve)); });
  assert.ok(lines.some(line => /clearing failed/.test(line)));
});

test('bad settings are rejected', () => {
  assert.throws(() => createNotificationClearer({ hs: { hotkey: { bind() {} } }, passes: 0 }), /passes/);
  assert.throws(() => createNotificationClearer({ hs: { hotkey: { bind() {} } }, passDelaySeconds: -1 }), /passDelaySeconds/);
  assert.throws(() => createNotificationClearer({ hs: {} }), /hs\.hotkey/);
});

test('init.js starts it at Hyper+`, and the Help grid, hotkey docs and changelog list it', () => {
  const root = path.join(__dirname, '..');
  const init = fs.readFileSync(path.join(root, 'init.js'), 'utf8');
  assert.match(init, /startController\("clear notifications", "Hyper\+`"/);
  assert.match(init, /mods: HYPER, key: "`", chord: "Hyper\+`"/);
  assert.match(fs.readFileSync(path.join(root, 'grids/apps-launchers.js'), 'utf8'), /\["`", "Clear Notifications"/);
  assert.match(fs.readFileSync(path.join(root, 'docs/HOTKEYS.md'), 'utf8'), /\| Hyper\+` \|/);
});
