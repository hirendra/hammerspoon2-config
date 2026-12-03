# KSheet

Press **Alt+S** to see every keyboard shortcut in the frontmost app's menus, on one
sheet.

Ported from ashfinal's Hammerspoon 1 KSheet Spoon, with the same behaviour.

## Using it

1. In any app, press **Alt+S**.
2. A sheet covering most of the screen lists the app's menus, each with its
   shortcuts: `⇧⌘N  New Window`. Shortcuts for currently disabled items are dimmed.
   Submenu items show their path, e.g. `Find › Find Next`.
3. Close it with **Escape**, **Q**, **Alt+S** again, or a click anywhere. Focus goes
   back to the app.

Menus with no shortcuts are left out. The sheet follows the system's light or dark
appearance.

## Where the shortcuts come from

Hammerspoon 2's `getMenuItems()` returns menu titles only, so KSheet reads the
app's accessibility tree instead. It walks `AXMenuBar`, and for each menu item
reads:
- `AXMenuItemCmdChar`;
- `AXMenuItemCmdGlyph` (for keys like ⎋ ⌫ ↩ and F-keys);
- `AXMenuItemCmdVirtualKey`;
- `AXMenuItemCmdModifiers`.

This needs Hammerspoon 2 to have Accessibility access, which it already needs for
window management. If an app's menus can't be read, you get a notification instead
of a sheet.

Each read is a call into the other app, so a huge menu (browser History or
Bookmarks) or an app that is slow to answer can take a while. The walk stops after
5 seconds or 4,000 elements and shows what it has. When that happens, the footer
says the sheet is incomplete.

## In this config

`init.js` starts it at load as `globalThis.hotkeyCheatsheet`. Startup is refused,
with a console warning, if Alt+S is already registered or macOS won't assign it.

Binding Alt+S means it no longer types `ß`, as in v1.

## Loading and starting

```js
const KSheet = hs.spoons.load("KSheet.spoon2");
KSheet.start();          // binds Alt+S
KSheet.show();           // open for the frontmost app now
KSheet.show(app);        // or for a given HSApplication
KSheet.hide();
KSheet.stop();           // closes the sheet and disables Alt+S; start() re-enables it
KSheet.getState();       // { active, visible }
```

`createController({ hs })` builds a separate controller with the same methods,
plus `toggle()`.

## Files

| File | Role |
|---|---|
| `lib/menu-shortcuts.js` | Walks the accessibility tree; turns modifier masks and glyphs into `⌃⌥⇧⌘` labels |
| `lib/sheet-html.js` | Renders the sheet as HTML |
| `lib/cheatsheet.js` | Alt+S, the window and the close keys |

## Requirements

`hs.ui.webview` needs macOS 26 or later.
