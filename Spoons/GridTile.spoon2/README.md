# GridTile

A window-tiling overlay. Double-tap F3 and the screen is covered by an 8×5 grid of
labelled cells. Type two labels and the focused window fills the rectangle between
those two cells.

Ported from the Hammerspoon 1 GridTile Spoon.

## Using it

1. Focus the window you want to move.
2. Double-tap **F3**.
3. Type the label of one corner cell, then the label of the opposite corner. Type
   the same label twice for a single cell.
4. **Escape** cancels.

The cell labels follow the keyboard layout, so position on screen matches position
on the keys:

```
1  2  3  4  7  8  9  0
q  w  e  r  u  i  o  p
Q  W  E  R  U  I  I  P      (Shift + letter)
a  s  d  f  j  k  l  ;
z  x  c  v  n  m  ,  .
```

The cells are not equal sizes. Columns are weighted 1-2-3-3-3-3-2-1 and rows
1-2-3-2-1, so the cells near the middle of the screen are larger.

## How F3 becomes F18

The Spoon binds **F18** with no modifiers. Karabiner-Elements turns a double-tap of
F3 into F18. Without that Karabiner rule, press F18 directly (or remap something
else to it).

## Loading and starting

```js
const GridTile = hs.spoons.load("GridTile.spoon2");
GridTile.start();   // binds F18
GridTile.stop();    // removes it
```

`start()` refuses if F18 is already bound in Hammerspoon 2, or if macOS reports
F18 unassignable. `createController({ hs, HSRect })`
builds a separate controller with `start()`/`stop()`; `init.js` uses that.

## Details

- The grid covers the screen of the focused window, minus the menu bar and Dock.
- The window is the one focused *when you type the second label*, as in v1.
- The third row has `I` twice, kept from v1 for muscle memory. Shift+I selects the
  second one (column 7).
