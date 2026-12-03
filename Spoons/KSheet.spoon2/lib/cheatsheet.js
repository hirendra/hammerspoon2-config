'use strict';

// KSheet controller: Alt+S shows the frontmost application's menu shortcuts in a
// sheet, as v1's KSheet did. Escape, Q, Alt+S again, or a click closes it.
//
// Importing this module binds nothing; start() installs Alt+S.

const { collectMenuShortcuts } = require('./menu-shortcuts.js');
const { renderSheet } = require('./sheet-html.js');

const TRIGGER = { mods: ['alt'], key: 's' };

function normalizeMods(mods) {
  return Array.isArray(mods) ? mods.map(m => String(m).toLowerCase()).sort().join('+') : '';
}

function createHotkeyCheatsheet({ hs = globalThis.hs, collect = collectMenuShortcuts } = {}) {
  if (!hs || !hs.hotkey || typeof hs.hotkey.bind !== 'function' ||
      typeof hs.hotkey.createModal !== 'function' ||
      typeof hs.hotkey.getHotkeys !== 'function' || typeof hs.hotkey.assignable !== 'function' ||
      !hs.application || typeof hs.application.frontmost !== 'function' ||
      !hs.screen || typeof hs.screen.main !== 'function' ||
      !hs.ui || typeof hs.ui.window !== 'function' || typeof hs.ui.webview !== 'function') {
    throw new TypeError('KSheet requires hs.hotkey, hs.application, hs.screen, hs.ui.window and hs.ui.webview (macOS 26+)');
  }

  let trigger = null;
  let modal = null;
  let sheet = null;       // { window, app }

  const notify = message => {
    try { hs.notify.show('KSheet', message); } catch (_) { console.warn(`[KSheet] ${message}`); }
  };

  function hide() {
    if (!sheet) return controller;
    const { window, app } = sheet;
    sheet = null;
    try { if (modal) modal.exit(); } catch (error) { console.error(`[KSheet] modal exit failed: ${String(error)}`); }
    try { window.destroy(); } catch (error) { console.error(`[KSheet] window destroy failed: ${String(error)}`); }
    // Showing the sheet brings Hammerspoon forward; hand focus back.
    try { if (app && typeof app.activate === 'function') app.activate(); } catch (_) { /* app may have quit */ }
    return controller;
  }

  /** Shows the sheet for `target`, or for the frontmost application. */
  function show(target) {
    if (sheet) return controller;
    const app = target || hs.application.frontmost();
    if (!app) { notify('No frontmost application'); return controller; }
    let menuBar = null;
    try { menuBar = app.axElement().attributeValue('AXMenuBar'); } catch (_) { menuBar = null; }
    if (!menuBar) { notify(`Can't read ${app.name}'s menus (is Accessibility access granted?)`); return controller; }

    const html = renderSheet(app.name || 'Application', collect(menuBar));
    const screen = hs.screen.main();
    const f = screen && screen.frame;
    if (!f || ![f.x, f.y, f.w, f.h].every(Number.isFinite) || f.w <= 0 || f.h <= 0) {
      notify('Could not determine the screen frame');
      return controller;
    }
    // v1's proportions: 85% of the width, 75% of the height, centred.
    const w = Math.round(f.w * 0.85), h = Math.round(f.h * 0.75);
    const frame = { x: Math.round(f.x + (f.w - w) / 2), y: Math.round(f.y + (f.h - h) / 2), w, h };

    const webview = hs.ui.webview()
      .onMessage('ksheet', body => { if (body === 'close') hide(); return true; })
      .loadHTML(html);
    const window = hs.ui.window(frame)
      .titled(false)
      .level('floating')
      .webview(webview);
    sheet = { window, app };
    window.show();

    if (!modal) {
      modal = hs.hotkey.createModal([], '');
      modal.bind([], 'escape', () => hide());
      modal.bind([], 'q', () => hide());
    }
    modal.enter();
    return controller;
  }

  function toggle() {
    return sheet ? hide() : show();
  }

  const controller = {
    /** Binds Alt+S. Refuses if it is already registered or macOS won't assign it. */
    start() {
      if (trigger) {
        if (typeof trigger.isEnabled === 'function' && !trigger.isEnabled()) trigger.enable();
        return controller;
      }
      const wanted = normalizeMods(TRIGGER.mods);
      const taken = hs.hotkey.getHotkeys().some(h =>
        String(h.key).toLowerCase() === TRIGGER.key && normalizeMods(h.mods) === wanted);
      if (taken) throw new Error('Alt+S is already registered in Hammerspoon 2');
      if (!hs.hotkey.assignable(TRIGGER.mods, TRIGGER.key)) throw new Error('Alt+S is unavailable at the macOS level');
      trigger = hs.hotkey.bind(TRIGGER.mods, TRIGGER.key, () => {
        try { toggle(); } catch (error) { hide(); notify(`Could not show shortcuts: ${String(error)}`); }
      });
      if (!trigger) throw new Error('Could not bind Alt+S');
      return controller;
    },
    /** Closes the sheet and disables Alt+S; start() re-enables it. */
    stop() {
      hide();
      if (trigger && typeof trigger.disable === 'function') trigger.disable();
      return controller;
    },
    show, hide, toggle,
    getState() {
      const active = !!trigger && (typeof trigger.isEnabled !== 'function' || trigger.isEnabled());
      return { active, visible: !!sheet };
    },
  };
  return controller;
}

module.exports = { createHotkeyCheatsheet, TRIGGER };
