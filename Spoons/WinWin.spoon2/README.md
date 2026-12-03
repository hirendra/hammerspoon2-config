# WinWin

Fine-grained window moving and resizing from a grid, with undo. Press **Hyper+R**
and nudge, snap, resize or move the focused window, then press Escape when it is
where you want it.

Ported from ashfinal's Hammerspoon 1 WinWin Spoon.

## Using it

Press **Hyper+R** to open the Window Resize grid. Most actions keep the grid open,
so you can chain several. Press **Escape** to close it.

| Keys | Action |
|---|---|
| `a` `w` `s` `d` | Move left / up / down / right by 1/30 of the screen (hold to repeat) |
| `h` `k` `j` `l` | Left / top / bottom / right half |
| `y` `u` `i` `o` | NW / SW / SE / NE quarter |
| `f` | Fill the screen |
| `c` | Centre |
| `g` | Centred square, cycling full → ¾ → ½ of the screen (only when the caller passes `centredSquare`; this config passes MiroWindowsManager's cycle) |
| `=` `-` | Grow / shrink by 1/30 of the screen on each side (hold to repeat) |
| Space | Move to the next display |
| `[` `]` | Undo / redo |
| `` ` `` | Move the mouse pointer to the centre of the window |

If no window is focused, you get a "No focused window!" notification.

## Undo history

Every change records the window's previous frame, so `[` steps back and `]`
steps forward again. History is kept per window, for up to 100 windows and 100
frames each. It lives in memory and is lost on reload.

## Loading

```js
const WinWin = hs.spoons.load("WinWin.spoon2");
const grid = WinWin.createGrid({ GridCraft, gridConfig, hs, HSRect });  // binds Hyper+R
// optional: centredSquare: win => miro.cycleCenteredSize(win) adds the g card
// or just the actions, to put in a grid of your own:
const rows = WinWin.createActions({ GridCraft, hs, HSRect });
```

Loading is inert. `createGrid()` binds the trigger straight away. There is no
`start()`/`stop()`; destroy the returned grid to unbind it. Depends on GridCraft.
