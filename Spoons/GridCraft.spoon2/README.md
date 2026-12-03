# GridCraft

Keyboard-driven action grids. Press a trigger chord and a grid of labelled cards
appears in the middle of the screen. Each card has a key, an icon and a
description. Press a card's key to run its action or open a sub-grid. The idea
comes from StarCraft II's grid hotkeys.

Every grid in this config is a GridCraft grid. That includes Hyper+A (Actions),
Hyper+X (Xtra Apps), Hyper+0 (System Toggles), Hyper+8 (Layouts), Hyper+R
(Window Resize), Hyper+' (menu bar items), Hyper+\ (Folders), and Super+A.

Ported from Micah R Ledbetter's Hammerspoon 1 GridCraft Spoon.

## Using a grid

| Key | Effect |
|---|---|
| Trigger chord | Opens the grid |
| A card's key | Runs the action, or opens its sub-grid |
| Escape | Closes the grid (and any open sub-grid) |
| Trigger chord again | Closes the grid |

The selected card flashes before the action runs, so you can see what you hit.
After the action runs, the grid closes, unless the action is `persistent` or
`repeatable`.

## Loading

```js
const GridCraft = hs.spoons.load("GridCraft.spoon2");
```

Loading is inert. Building a root grid (`Grid.new` with a key) binds its trigger
straight away. The canvas and the card keys only exist while the grid is open.

## API

### `Grid.new(mods, key, rows, title, config)`

- `mods`, `key`: the trigger chord, e.g. `["cmd","shift","ctrl","alt"], "a"`.
  Pass `null, null` for a grid with no trigger: a sub-grid, or one you open
  yourself with `start()`.
- `rows`: an array of rows, each an array of `Action`s.
- `title`: shown across the top of the grid.
- `config`: a `Configuration`; defaults to `Configuration.new()`.

Methods: `start()` opens it, `stop()` closes it, `destroy()` closes it and
removes its trigger, and `setConfiguration(config)` applies to the grid and all
its sub-grids.

### `Action.new(options)`

| Option | Meaning |
|---|---|
| `key` | The key that selects the card. A card with no key is drawn but inert. |
| `mods` | Modifiers for `key` inside the grid (usually none). |
| `description` | Card label. A function is a live label, re-read each time the grid is drawn and after every `persistent` or `repeatable` action. |
| `icon` | An icon from `Icon` (see below). |
| `handler` | Function to run. |
| `application` | App name or path: activates it if running, otherwise launches it. |
| `applicationIsBundleID` | `true` if `application` is a bundle ID. |
| `file` | Opens the file or folder. |
| `submenu` | An array of rows (or a `Grid`), opened as a sub-grid. |
| `empty` | `true` reserves the slot and shows "No action". |
| `persistent` | Keep the grid open after the action runs. |
| `repeatable` | Keep the grid open, and repeat while the key is held. |

The first of `empty`, `application`, `file`, `submenu` or `handler` decides
the card's behaviour.

### `Icon`

| Helper | Source |
|---|---|
| `Icon.phosphor(name, weight)` | A bundled Phosphor SVG from `assets/phosphor/<weight>/` |
| `Icon.forApplication(target, isBundleID)` | An app's icon. Pass a bundle ID with `true`: it survives the app moving (e.g. into `/Applications/Setapp`). |
| `Icon.fromMacIcon(path)` | The Finder icon for any path |
| `Icon.fileContents(path)` | An image file used as the icon |
| `Icon.fromImage(image)` | An `HSImage` already in memory (for example one drawn on a canvas) used as the icon |
| `Icon.empty()` | No icon |

`Icon.fromMacIcon()` does not fail on a missing path: macOS hands back a generic
document icon. Prefer `forApplication(bundleID, true)` for apps.

Only the Phosphor icons this config uses are bundled. To use another one, copy its
SVG into `assets/phosphor/<weight>/` and change `currentColor` to `#FFFFFF` (see
`assets/phosphor/README.md`).

### `Configuration`

```js
const config = GridCraft.Configuration.new().replace({ iconSize: 48 });
```

| Setting | Default | Meaning |
|---|---|---|
| `animationMs` | 150 | Selection flash and close delay. 0 disables it. |
| `gridMaxWidth` / `gridMaxHeight` | 1024 / 768 | Largest grid size, in points |
| `iconSize` | 64 | Icon size; icons are dropped when a card is too small for one |
| `displayScreen` | `"main"` | `"main"` (the screen with the focused window), `"mouse"` (the screen under the pointer, via `hs.mouse.getCurrentScreen()`; falls back to `"main"`) or `"primary"` |

`replace()` validates every value before applying any. A non-finite size would
reach `hs.canvas.create()`, and that terminates Hammerspoon 2 with no catchable
error.

## Example

```js
const { Grid, Action, Icon } = GridCraft;
Grid.new(["cmd", "shift", "ctrl", "alt"], "a", [
  [
    Action.new({ key: "s", application: "com.apple.Safari", applicationIsBundleID: true }),
    Action.new({ key: "d", description: "Downloads", file: `${hs.fs.homeDirectory()}/Downloads`,
                 icon: Icon.phosphor("download-bold", "bold") }),
  ],
  [Action.new({ key: "6", empty: true })],
], "Actions");
```

## Limits

- A sub-grid can't be moved to a different parent once it has been opened.
