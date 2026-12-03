# MiroWindowsManager

Snap the focused window to halves, thirds and two-thirds of the screen with
**Hyper+arrow keys** (Hyper = Cmd+Shift+Ctrl+Alt; Caps Lock via Karabiner).

Ported from Miro Mannino's Hammerspoon 1 Spoon.

## Using it

| Keys | Effect |
|---|---|
| Hyper+Left / Right | Snap to the left / right edge. Press again to cycle ½ → ⅓ → ⅔. |
| Hyper+Up / Down | Same, for the top / bottom edge. |
| Hyper+Left+Right together | Fill the screen's full width (keeps the height) |
| Hyper+Up+Down together | Fill the full height (keeps the width) |
| Hyper+F | Centred square, cycling full → 18/24 → 12/24 of the screen. **Not bound in this config:** Hyper+F opens Finder; the cycle is on `g` in the Hyper+R grid instead. |

When a window snaps to one edge, it also fills the other direction, unless it is
already flush with that direction's edges. A window that is not at any of the snap
sizes starts the cycle at ½.

Positions use v1's 24×24 grid with a 5-point gutter, so windows land on the same
pixels they did in Hammerspoon 1.

## Loading and starting

```js
const Miro = hs.spoons.load("MiroWindowsManager.spoon2");
Miro.bindHotkeys({ up: true, down: true, left: true, right: true });  // omit f
Miro.start();
```

The chords are fixed. `bindHotkeys()` chooses *which* actions to bind (`up`,
`down`, `left`, `right`, `f`), not which keys. Leave it out to bind all five.

`start()` refuses, and rolls back anything it bound, when:
- a chord is already registered in Hammerspoon 2;
- macOS reports a chord unassignable.

| Call | Effect |
|---|---|
| `start()` / `stop()` | Bind or remove the hotkeys |
| `getState()` | `{ active, cleanupPending, count }` |
| `createController({ hs, HSRect, keys })` | A separate controller, as `init.js` uses |
| `supportedKeys` | `['up','down','left','right','f']` |

## Details

- v1 used `hs.grid`, which Hammerspoon 2 doesn't have; the grid maths is
  reimplemented on `hs.window` and `HSRect`.
- `lib/hotkey-set.js` is an identical copy of the one in
  `WindowScreenLeftAndRight.spoon2`. Each bundle carries its own copy so either can
  be installed alone.
