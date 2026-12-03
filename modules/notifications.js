'use strict';

// Hyper+`: dismiss every notification on screen.
//
// Banners, alerts and stacks belong to the NotificationCenter process, and its
// Accessibility tree labels each one by subrole:
//   AXNotificationCenterBanner      a banner                    action "Close"
//   AXNotificationCenterAlert       a persistent alert          action "Close"
//   AXNotificationCenterAlertStack  several grouped together    action "Clear All"
// The actions are named like "Name:Close\nTarget:0x0\nSelector:(null)", so they are matched
// by prefix and performed under the exact name macOS returned. Only those two actions are
// ever pressed: never Accept, Decline or Show Details.
//
// Dismissing one notification animates and can reveal one behind it, so the screen is
// scanned again until nothing is left, up to `passes` times. A notification already
// cleared is not found again; one that refuses to go is counted and logged.
//
// Importing is inert. start() binds the chord after the injected chord check; clear()
// can also be called directly. Nothing is posted when there is nothing to clear, since a
// notification about notifications would defeat the point.

const BUNDLE_ID = 'com.apple.notificationcenterui';
const NOTIFICATION = /^AXNotificationCenter(Alert|Banner|AlertStack)$/;
const STACK = 'AXNotificationCenterAlertStack';
const CLEAR_ALL = /^Name:Clear All\b/;
const CLOSE = /^Name:Close\b/;

/** Every notification element under `element`, not looking inside one once found. */
function findNotifications(element, maxDepth, depth = 0, found = []) {
  if (!element || depth > maxDepth) return found;
  if (NOTIFICATION.test(element.subrole || '')) { found.push(element); return found; }
  let children = [];
  try { children = element.children() || []; } catch (error) { children = []; }
  for (const child of children) findNotifications(child, maxDepth, depth + 1, found);
  return found;
}

/** The name of the action that dismisses `element` (Clear All for a stack, else Close), or null. */
function dismissAction(element) {
  let names = [];
  try { names = element.actionNames() || []; } catch (error) { return null; }
  const wanted = element.subrole === STACK ? CLEAR_ALL : CLOSE;
  return names.find(name => wanted.test(name)) || null;
}

function createNotificationClearer({
  hs = globalThis.hs, mods, key, chord = 'clear-notifications chord', checkChord = () => {},
  passes = 5, passDelaySeconds = 0.3, maxDepth = 8, match = null,
} = {}) {
  if (!hs || !hs.hotkey || typeof hs.hotkey.bind !== 'function') throw new TypeError('Notification clearer needs hs.hotkey.bind');
  if (!Number.isInteger(passes) || passes < 1) throw new RangeError('passes must be a whole number above 0');
  if (!(passDelaySeconds >= 0)) throw new RangeError('passDelaySeconds must be 0 or more');

  let hotkey = null;
  let running = null;

  const pause = seconds => new Promise(resolve => hs.timer.doAfter(seconds, resolve));

  function root() {
    const app = hs.application.runningApplications().find(candidate => candidate.bundleID === BUNDLE_ID);
    return app ? hs.ax.applicationElement(app) : null;
  }

  /** What is on screen now. `match` (a RegExp on the description) narrows it, for testing without touching real ones. */
  function visible() {
    const top = root();
    if (!top) return null;
    const all = findNotifications(top, maxDepth);
    return match ? all.filter(element => match.test(element.elementDescription || '')) : all;
  }

  /** Dismisses everything on screen; resolves to `{ cleared, failed, passes }` (failed: still on screen after the last pass). A press while one is running shares it. */
  function clear() {
    if (running) return running;
    running = (async () => {
      const result = { cleared: 0, failed: 0, passes: 0 };
      try {
        for (let pass = 1; pass <= passes; pass++) {
          const items = visible();
          if (items === null) { console.warn('[Notifications] Notification Center is not running'); break; }
          if (!items.length) break;
          result.passes = pass;
          let progressed = 0;
          for (const item of items) {
            const action = dismissAction(item);
            let done = false;
            try { done = !!action && item.performAction(action); } catch (error) { done = false; }
            if (done) progressed++;
          }
          result.cleared += progressed;
          if (!progressed) break;
          await pause(passDelaySeconds);
        }
        // `failed` is what is still on screen at the end, however many times it was tried.
        const left = visible();
        result.failed = left ? left.length : 0;
        if (result.failed) console.warn(`[Notifications] ${result.failed} notification(s) could not be dismissed`);
      } finally {
        running = null;
      }
      return result;
    })();
    return running;
  }

  const safeClear = () => clear().catch(error => console.warn(`[Notifications] clearing failed: ${String(error)}`));

  function start() {
    if (hotkey) return api;
    checkChord(mods, key, chord);
    hotkey = hs.hotkey.bind(mods, key, safeClear);
    if (!hotkey) throw new Error(`could not bind ${chord}`);
    return api;
  }

  function stop() {
    if (hotkey) hotkey.destroy();
    hotkey = null;
    return api;
  }

  const api = { start, stop, clear, getState: () => ({ active: !!hotkey, clearing: !!running }) };
  return api;
}

module.exports = { createNotificationClearer, findNotifications, dismissAction, BUNDLE_ID };
