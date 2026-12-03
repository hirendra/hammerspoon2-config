'use strict';

// Reads an application's menu-bar keyboard shortcuts through the accessibility tree.
//
// v1's KSheet read `AXMenuItemCmdChar`, `AXMenuItemCmdGlyph` and
// `AXMenuItemCmdModifiers` from `application:getMenuItems()`. Hammerspoon 2's
// `getMenuItems()` returns only titles, so this walks `app.axElement()`'s
// `AXMenuBar` directly and reads the same three attributes (plus the virtual key)
// from each menu item.
//
// Pure apart from the element calls it is handed, so it is tested with fake trees.

// AXMenuItemCmdModifiers is a bitmask in which Command is implied unless bit 3 is set.
const MOD_SHIFT = 1;
const MOD_OPTION = 2;
const MOD_CONTROL = 4;
const MOD_NO_COMMAND = 8;

// AXMenuItemCmdGlyph values (Carbon's kMenu*Glyph constants) for keys that have no
// printable character. 148 is the fn/globe key, as v1's workaround for Dictation.
const GLYPHS = {
  2: '⇥', 3: '⇥', 4: '⌤', 9: 'Space', 10: '⌦', 11: '↩', 13: '↩', 16: '↓', 23: '⌫',
  24: '←', 25: '↑', 26: '→', 27: '⎋', 28: '⌧', 98: '⇞', 99: '⇪', 100: '←', 101: '→',
  102: '↖', 103: 'Help', 104: '↑', 105: '↘', 106: '↓', 107: '⇟', 110: '⏻',
  111: 'F1', 112: 'F2', 113: 'F3', 114: 'F4', 115: 'F5', 116: 'F6', 117: 'F7',
  118: 'F8', 119: 'F9', 120: 'F10', 121: 'F11', 122: 'F12', 135: 'F13', 136: 'F14',
  137: 'F15', 148: 'fn',
};

// AppKit's function-key characters (NSUpArrowFunctionKey and friends), which some
// apps report as AXMenuItemCmdChar instead of a glyph.
const FUNCTION_KEY_CHARS = {
  0xF700: '↑', 0xF701: '↓', 0xF702: '←', 0xF703: '→', 0xF728: '⌦', 0xF729: '↖',
  0xF72B: '↘', 0xF72C: '⇞', 0xF72D: '⇟',
};
for (let n = 1; n <= 20; n += 1) FUNCTION_KEY_CHARS[0xF703 + n] = `F${n}`;

// Virtual key codes, for items that give only AXMenuItemCmdVirtualKey.
const VIRTUAL_KEYS = {
  36: '↩', 48: '⇥', 49: 'Space', 51: '⌫', 53: '⎋', 115: '↖', 116: '⇞', 117: '⌦',
  119: '↘', 121: '⇟', 123: '←', 124: '→', 125: '↓', 126: '↑',
  122: 'F1', 120: 'F2', 99: 'F3', 118: 'F4', 96: 'F5', 97: 'F6', 98: 'F7', 100: 'F8',
  101: 'F9', 109: 'F10', 103: 'F11', 111: 'F12',
};

/** ⌃⌥⇧⌘ prefix for an AXMenuItemCmdModifiers value. */
function modifierSymbols(mask) {
  const bits = Number.isInteger(mask) ? mask : 0;
  return (bits & MOD_CONTROL ? '⌃' : '') +
    (bits & MOD_OPTION ? '⌥' : '') +
    (bits & MOD_SHIFT ? '⇧' : '') +
    (bits & MOD_NO_COMMAND ? '' : '⌘');
}

/** The key part of a shortcut, or '' when the item has none. */
function keyLabel(char, glyph, virtualKey) {
  if (glyph != null && GLYPHS[glyph]) return GLYPHS[glyph];
  if (typeof char === 'string' && char !== '') {
    const code = char.codePointAt(0);
    if (FUNCTION_KEY_CHARS[code]) return FUNCTION_KEY_CHARS[code];
    if (code >= 0xF700 && code <= 0xF8FF) return '';   // unknown private-use key
    return char === ' ' ? 'Space' : char;
  }
  if (virtualKey != null && VIRTUAL_KEYS[virtualKey]) return VIRTUAL_KEYS[virtualKey];
  return '';
}

function safe(fn, fallback) {
  try {
    const value = fn();
    return value === undefined ? fallback : value;
  } catch (_) {
    return fallback;
  }
}

/**
 * Collects the shortcuts in an app's menu bar.
 *
 * @param {object} menuBar The app's `AXMenuBar` element.
 * @param {object} [limits]
 * @param {number} [limits.maxNodes=4000] Stop after visiting this many elements.
 * @param {number} [limits.maxMs=5000] Stop after this long. Menus such as Safari's
 *   History and Bookmarks can be very large, and each attribute read is a
 *   cross-process accessibility call.
 * @param {Function} [limits.now] Clock, for tests.
 * @returns {{menus: {title: string, items: {title: string, shortcut: string, enabled: boolean}[]}[], truncated: boolean}}
 *   Only menus with at least one shortcut are returned, in menu-bar order.
 */
function collectMenuShortcuts(menuBar, { maxNodes = 4000, maxMs = 5000, now = Date.now } = {}) {
  const started = now();
  let visited = 0;
  let truncated = false;
  const menus = [];

  const overBudget = () => {
    if (visited >= maxNodes || now() - started > maxMs) truncated = true;
    return truncated;
  };
  const children = el => safe(() => el.children(), []) || [];

  // Walks one AXMenu, descending into submenus, appending to `items`.
  const walkMenu = (menu, items, prefix) => {
    for (const item of children(menu)) {
      if (overBudget()) return;
      visited += 1;
      if (safe(() => item.role, null) !== 'AXMenuItem') continue;
      const title = String(safe(() => item.title, '') || '');
      const submenus = children(item).filter(c => safe(() => c.role, null) === 'AXMenu');
      if (submenus.length) {
        for (const sub of submenus) walkMenu(sub, items, title ? `${prefix}${title} › ` : prefix);
        continue;
      }
      const key = keyLabel(
        safe(() => item.attributeValue('AXMenuItemCmdChar'), null),
        safe(() => item.attributeValue('AXMenuItemCmdGlyph'), null),
        safe(() => item.attributeValue('AXMenuItemCmdVirtualKey'), null));
      if (!key || !title) continue;
      const mods = safe(() => item.attributeValue('AXMenuItemCmdModifiers'), 0);
      items.push({
        title: `${prefix}${title}`,
        shortcut: `${modifierSymbols(mods)}${key}`,
        enabled: safe(() => item.isEnabled, true) !== false,
      });
    }
  };

  for (const barItem of children(menuBar)) {
    if (overBudget()) break;
    visited += 1;
    if (safe(() => barItem.role, null) !== 'AXMenuBarItem') continue;
    const items = [];
    for (const menu of children(barItem)) walkMenu(menu, items, '');
    if (items.length) menus.push({ title: String(safe(() => barItem.title, '') || ''), items });
  }
  return { menus, truncated };
}

module.exports = { collectMenuShortcuts, modifierSymbols, keyLabel };
