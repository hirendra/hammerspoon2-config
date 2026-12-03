'use strict';

// Clicks a browser toolbar button by its accessibility name, exactly as if you
// clicked it: Safari and Chrome extension buttons ("Instapaper", "Add to Pinboard",
// "Obsidian Web Clipper"). Names don't change when buttons move, unlike positions.
//
// - In the toolbar: a real left click at the button's centre.
// - Not in the toolbar: the app's overflow button is clicked (Safari's » "more
//   toolbar items", Chrome's puzzle-piece "Extensions"), and the entry with the
//   same name is clicked in the menu that opens.
// - Not visible (hidden toolbar, full screen, off screen): nothing is clicked, and
//   `onMissing` says why. A click there could land on the page instead.
// The pointer is put back where it was afterwards.
//
// Chrome adds a second line to an extension's name ("…\nHas access to this site")
// that changes from site to site, so only the first line is compared.
//
// The accessibility press (AXPress) is not used: Safari runs the extension but
// reports an error, so the outcome can't be told apart from a real failure.

const OVERFLOW = ['more toolbar items', 'Extensions'];
const BUTTON_ROLES = ['AXButton', 'AXPopUpButton', 'AXMenuItem'];
const MOUSE_MOVED = 5;

const nameOf = el => String(el.elementDescription || el.title || '').split('\n')[0];
const isNamed = (el, name) => BUTTON_ROLES.includes(el.role) && nameOf(el) === name;

function appElement(hs, app) { return hs.ax.applicationElement(app); }

function mainWindow(hs, app) {
  const ax = appElement(hs, app);
  return ax && (ax.attributeValue('AXMainWindow') || ax.attributeValue('AXFocusedWindow'));
}

// Every element under `root` (to `maxDepth`) for which `match` is true. Page
// content (AXWebArea) is never searched: a page could contain the same words.
function findAll(root, match, maxDepth = 10, depth = 0, out = []) {
  if (!root || depth > maxDepth) return out;
  for (const child of root.children()) {
    if (match(child)) out.push(child);
    if (child.role !== 'AXWebArea') findAll(child, match, maxDepth, depth + 1, out);
  }
  return out;
}

// The toolbars of the app's main window, outermost first.
function toolbarsOf(window) {
  const all = findAll(window, el => el.role === 'AXToolbar', 6);
  return all.filter(bar => !all.some(other => other !== bar && findAll(other, el => el === bar, 6).length));
}

function findInToolbars(toolbars, match) {
  for (const bar of toolbars) {
    const [found] = findAll(bar, match, 6);
    if (found) return found;
  }
  return null;
}

// The button named `name` in the main window's toolbar, or null.
function findToolbarButton(hs, app, name) {
  return findInToolbars(toolbarsOf(mainWindow(hs, app)), el => isNamed(el, name));
}

const centre = frame => ({ x: frame.x + frame.w / 2, y: frame.y + frame.h / 2 });
const inside = (point, frame) => !!frame && frame.w > 0 && frame.h > 0 &&
  point.x >= frame.x && point.x <= frame.x + frame.w && point.y >= frame.y && point.y <= frame.y + frame.h;

// True when `element` is drawn where a click would reach it: non-empty, inside its
// window, and on a display.
function isVisible(hs, element, window) {
  const frame = element && element.frame;
  if (!frame || !(frame.w > 0) || !(frame.h > 0)) return false;
  const point = centre(frame);
  if (window && !inside(point, window.frame)) return false;
  const screens = hs.screen && typeof hs.screen.all === 'function' ? hs.screen.all() : [];
  return !screens.length || screens.some(screen => inside(point, screen.frame));
}

// After the overflow button is clicked: Safari attaches a menu to the button;
// Chrome opens a small separate window. Look in both for the named entry.
function findOverflowEntry(hs, app, overflow, window, name) {
  const [inMenu] = findAll(overflow, el => isNamed(el, name), 3);
  if (inMenu) return inMenu;
  const ax = appElement(hs, app);
  const others = ax && typeof ax.children === 'function'
    ? ax.children().filter(el => el.role === 'AXWindow' && el !== window &&
        !(typeof el.isEqualToElement === 'function' && el.isEqualToElement(window)))
    : [];
  for (const popup of others) {
    const [entry] = findAll(popup, el => isNamed(el, name), 14);
    if (entry) return entry;
  }
  return null;
}

function clickToolbarButton({ hs = globalThis.hs, app, name, appName = 'the app', onMissing = () => {} }) {
  if (!hs || !hs.ax || typeof hs.ax.applicationElement !== 'function' ||
      !hs.eventtap || typeof hs.eventtap.leftClick !== 'function' || !hs.timer) {
    onMissing('Hammerspoon 2 accessibility and click APIs are unavailable');
    return Promise.resolve(false);
  }
  const missing = message => { onMissing(message); return false; };
  const window = mainWindow(hs, app);
  const toolbars = toolbarsOf(window).filter(bar => isVisible(hs, bar, window));
  if (!toolbars.length) {
    return Promise.resolve(missing(`${appName}'s toolbar isn't visible (hidden, or full screen). Show it, then try again.`));
  }
  const button = findInToolbars(toolbars, el => isNamed(el, name));
  const overflow = button ? null : findInToolbars(toolbars, el => OVERFLOW.includes(nameOf(el)) &&
    ['AXButton', 'AXPopUpButton'].includes(el.role));
  if (button && !isVisible(hs, button, window)) {
    return Promise.resolve(missing(`"${name}" in ${appName}'s toolbar isn't visible on screen.`));
  }
  if (!button && !(overflow && isVisible(hs, overflow, window))) {
    return Promise.resolve(missing(`"${name}" isn't in ${appName}'s toolbar. Is the extension turned on?`));
  }

  const before = typeof hs.eventtap.mouseLocation === 'function' ? hs.eventtap.mouseLocation() : null;
  const click = point => hs.eventtap.leftClick(point.x, point.y);
  const restorePointer = () => {
    if (!before || typeof hs.eventtap.makeMouseEvent !== 'function') return;
    hs.timer.doAfter(0.1, () => {
      const move = hs.eventtap.makeMouseEvent(MOUSE_MOVED, before.x, before.y, 0);
      if (move && typeof move.post === 'function') move.post();
    });
  };
  const later = (seconds, fn) => new Promise(resolve => hs.timer.doAfter(seconds, () => resolve(fn())));

  app.activate();
  // Give the app a moment to come to the front, so the click reaches the toolbar.
  return later(0.15, () => {
    if (button) {
      click(centre(button.frame));
      restorePointer();
      return true;
    }
    click(centre(overflow.frame));
    return later(0.6, () => {
      const entry = findOverflowEntry(hs, app, overflow, window, name);
      if (!entry || !entry.frame) {
        hs.eventtap.keyStroke([], 'escape');
        restorePointer();
        const menuName = nameOf(overflow) === 'Extensions' ? 'Extensions' : '»';
        return missing(`"${name}" isn't in ${appName}'s toolbar or its ${menuName} menu. Is the extension turned on?`);
      }
      click(centre(entry.frame));
      restorePointer();
      return true;
    });
  });
}

module.exports = { findToolbarButton, clickToolbarButton, isVisible };
