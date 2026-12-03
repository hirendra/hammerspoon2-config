# Layouts

Save the current window arrangement under a name, and restore it later. Restoring
relaunches each app and puts its windows back where they were.

Ported from Hiren Hindocha's Hammerspoon 1 Layouts Spoon.

## Using it

Press **Hyper+8** to open the Window Layouts grid:

| Key | Effect |
|---|---|
| `s` | **Save Current Layout**: asks for a name and saves every visible window's position |
| `d` | **Delete Layout**: pick a saved layout from a chooser |
| `1`, `2`, `3`, … `q`, `w`, … | Restore that saved layout |

When nothing is saved yet, the grid shows a single "No layouts saved" card.

### What restoring does

1. Hides every app except Finder, and collapses Finder windows, so the result is
   not mixed with whatever was open before.
2. For each app in the layout, launches it (`open -a`) and waits for it to start.
3. Moves its windows to their saved frames, on the display they were saved on.

A display that is no longer connected is skipped, along with its apps. An app that
fails to launch produces a notification, and the rest of the layout still restores.

## Storage

- Layouts are read from and saved to `~/.hammerspoon2/layouts.json`. The folder is
  created on the first save if it doesn't exist.
- Layouts are keyed by display UUID, then app name, then window frames.

## Loading

```js
const Layouts = hs.spoons.load("Layouts.spoon2");
const grid = Layouts.createGrid({ hs, GridCraft, gridConfig, HSRect });  // reads layouts, binds Hyper+8
Layouts.bindURL(hs, grid);   // optional: hammerspoon2://layouts?layout=<name>
```

Loading is inert. `createGrid()` is not: it reads the saved layouts and binds the
trigger. There is no `start()`/`stop()`; destroy the returned grid to unbind.

`bindURL()` adds a URL route that restores a layout by name, for use from other
apps. This config doesn't call it, so the route is not registered.

## Details

- Key `d` is in v1's list of layout keys and is also Delete, so it is skipped for
  layouts; `s` is skipped too. Layouts take the remaining keys of
  `1234567890qwertyuiopfghjkzxcvbnm`, in order.
- Depends on GridCraft and on `hs.ui.textPrompt`, `hs.chooser`,
  `hs.osascript` and `hs.task`.
