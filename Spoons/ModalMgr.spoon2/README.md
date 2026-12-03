# ModalMgr

The framework behind the **Super** chords (Super = Ctrl+Cmd+Alt). It claims the
chords safely and calls actions you supply. It also exposes Hammerspoon 2's native
modal hotkey groups.

Ported from ashfinal's Hammerspoon 1 ModalMgr Spoon. As in v1, the Spoon owns the
key handling and the config supplies what each key does. It is **not** a Lua API
compatibility shim: v1's method names are not reproduced.

## Using it

| Keys | Action | In this config |
|---|---|---|
| Super+A | App Actions: a grid of actions for the frontmost app | Active |
| Super+/ | Espanso search | Active |

## The supervisor

```js
const ModalMgr = hs.spoons.load("ModalMgr.spoon2");
const supervisor = ModalMgr.createSupervisor({
  gridConfig,                 // supplies hotkeys.super, the Super modifiers
  keys: ["a", "/"],           // subset of "a", "/"; omit for both
  handlers: () => require("./modules/super-actions.js"),
  onUnavailable: message => hs.notify.show("Super", message),
});
supervisor.start();
```

`handlers` is an object, or a function returning one, with `showAppActions` and
`launchEspansoSearch`. A function is not called until the
first key press, so heavy action modules don't load at config start.

`start()` refuses if a chord is already registered, or if macOS reports one
unassignable. If binding fails partway, everything it bound
is rolled back. `stop()` removes the chords. `getState()` returns
`{ active, cleanupPending, count, keys }`.

`createController(options)` is an alias of `createSupervisor(options)`.

## Native modals

```js
const modal = ModalMgr.createModal([], "");   // hs.hotkey.createModal()
modal.bind([], "escape", () => modal.exit());
modal.enter();
```

This is a pass-through to `hs.hotkey.createModal()`. It throws a clear `TypeError`
if that API is missing.
