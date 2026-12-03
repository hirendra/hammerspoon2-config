# WindowScreenLeftAndRight

Move the focused window to the display on its left or right with
**Cmd+Ctrl+Left** and **Cmd+Ctrl+Right**.

Ported from Diego Zamboni's Hammerspoon 1 Spoon.

## Using it

| Keys | Effect |
|---|---|
| Cmd+Ctrl+Left | Move the focused window to the display to the west |
| Cmd+Ctrl+Right | Move it to the display to the east |

If there is no display on that side, nothing happens.

**The window keeps its relative place.** A window covering the left half of one
display covers the left half of the other. On displays of different shapes, such
as a landscape and a portrait monitor, it is rescaled proportionally. This matches
v1, which mapped the frame through `toUnitRect` / `fromUnitRect`.

## Loading and starting

```js
const Screens = hs.spoons.load("WindowScreenLeftAndRight.spoon2");
Screens.bindHotkeys({ "screen-left": true, "screen-right": true });  // optional
Screens.start();
```

The chords are fixed. `bindHotkeys()` chooses which of `screen-left` and
`screen-right` to bind; leave it out to bind both.

`start()` refuses, and rolls back anything it bound, when:
- a chord is already registered in Hammerspoon 2;
- macOS reports a chord unassignable.

| Call | Effect |
|---|---|
| `start()` / `stop()` | Bind or remove the hotkeys |
| `getState()` | `{ active, cleanupPending, count }` |
| `createController({ hs, HSRect, keys })` | A separate controller, as `init.js` uses |
| `supportedKeys` | `['screen-left','screen-right']` |

## Details

- Neighbouring displays come from `hs.screen`'s `toWest()` / `toEast()`.
- `lib/hotkey-set.js` is an identical copy of the one in
  `MiroWindowsManager.spoon2`, so either bundle can be installed alone.
