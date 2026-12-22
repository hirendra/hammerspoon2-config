# Architecture

How the config is put together, for anyone changing the code rather than the
settings.

## Layout

```
init.js            Entry point. Loads Spoons, then turns on each feature behind checks.
config/            Personal settings: user.js, user.example.js, and the loader index.js.
Spoons/            Self-contained .spoon2 bundles (below).
modules/           Config-level code: app actions, music, location, VPN, firewall, watchers.
grids/             One file per GridCraft grid.
scripts/           The smoke test (smoke.cjs) and its hotkey snapshot.
tests/             Node test suite (npm test).
docs/              Install, configuration, hotkey and architecture guides.
bundle.js          Vendors npm packages for the Hammerspoon 2 JS runtime (npm run bundle).
```

## Three rules that run through everything

- **Importing is inert.** Requiring any file binds no hotkey, starts no timer and
  moves no window. Side effects happen only in an explicit `start()` or factory call.
  That is what lets `init.js` load everything first and then decide what to switch on.
- **Activation is checked.** Before claiming a global chord, `init.js` checks that no
  Hammerspoon 2 hotkey already owns it and that macOS reports it assignable
  (`assertChordFree`). A failed check logs one "… remains inactive: <reason>" line and
  skips that feature; it never stops the load.
- **Personal values live in `config/user.js`.** Code reads them through
  `config/index.js`, which loads `user.js`, or `user.example.js` when `user.js` is
  missing. Only a missing file falls back: a `user.js` that throws stops the load, so a
  typo can't silently run on placeholder values. `tests/hs2-config.test.cjs` keeps the
  two files' settings identical and fails if a moved value reappears in code.

## How `init.js` runs

`init.js` is read top to bottom, in sections:

1. **Helpers.** `assertChordFree`, `startGrid`, `startGridAsync` and `startController`
   wrap each feature so that a failure logs and moves on.
2. **Spoons and grid engine.** Loads every Spoon with `hs.spoons.load()` and checks the
   GridCraft engine. This runs before any hotkey, so a failure here stops everything;
   see *Writing a Spoon* below.
3. **Keyboard.** Alt+S and the Hyper+key app launchers.
4. **Grids, Windows, More grids.** Each grid's chord, built from the factories in
   `grids/` and the cards in `config/user.js`.
5. **URL handlers.** `hammerspoon2://music`, `jumpto`, `layouts`, `qb` and the music
   player events. Registering a handler runs nothing.
6. **Watchers.** The Wi-Fi firewall watcher and the Tailscale DNS watcher.
7. **Startup logo.** The last line; `modules/load-report.js` records that it was reached.

## Grids and cards

A grid is a GridCraft `Grid` of rows of `Action`s. The grids whose contents are
personal (Actions, Notes, Jump To, Thaw, the app launchers) build their rows from
`config/user.js`. `modules/grid-cards.js` turns an icon string into a GridCraft icon
and rejects a card that names no action or several. Cards with real logic (Hookmark,
Folders, VPN…) are *built-ins*: the config names them, and their code stays in the
grid file.

## Spoons

Every Spoon is a real `.spoon2` bundle in [`Spoons/`](../Spoons). Its implementation
lives in the bundle's own `lib/`, and **no bundle requires a path outside itself**, so
each could be installed on its own. `tests/hs2-spoon-selfcontained.test.cjs` enforces it.

| Spoon | Trigger | Ported from (Hammerspoon 1) |
|---|---|---|
| `GridCraft.spoon2` | engine for 13 grids | `init.lua` |
| `ModalMgr.spoon2` | Super+A, Super+/ | `init.lua` supervisor |
| `Coffee.spoon2` | menu bar | `init.lua` |
| `MiroWindowsManager.spoon2` | Hyper+arrows; centred squares on `g` in Hyper+R | `windowmgmt.lua` |
| `WindowScreenLeftAndRight.spoon2` | Cmd+Ctrl+Left/Right | `windowmgmt.lua` |
| `WinWin.spoon2` | Hyper+R | `resizegrid.lua` |
| `Layouts.spoon2` | Hyper+8 | `layoutsgrid.lua` |
| `GridTile.spoon2` | F18 | `init.lua` |
| `KSheet.spoon2` | Alt+S | `modules/cheatsheetM.lua` |
| `WiFiTransitions.spoon2` | Wi-Fi change | `init.lua`, `modules/firewall.lua` |
| `FadeLogo.spoon2` | launch | `init.lua` |

[`modules/spoons.js`](../modules/spoons.js) is the machine-readable inventory,
including Hammerspoon 1 Spoons deliberately not ported (`SpoonInstall`, `VimMode`).
A test checks it against the directory.

### Facades

Several `modules/` and `grids/` files are thin facades that re-export from the Spoon
that owns the code, for example `modules/window.js`, `grids/resize.js` and
`modules/coffee.js`. The rest of the config and the tests import those paths; the
dependency points into the bundles, never out of them.

One facade does real work. `modules/window.js` combines MiroWindowsManager and
WindowScreenLeftAndRight into one keyboard surface. Both Spoons expose `preflight()`
and `bind()` separately, and the facade runs every preflight before any bind, so a
conflict in either leaves the keyboard untouched.

## Tests

```bash
npm test                                             # the whole suite
node --test tests/hs2-config.test.cjs                # one file
```

The suite runs under Node against mocked `hs` APIs. It proves a feature is *wired*
correctly: construction, checks, contracts. It cannot prove a window moved.

Under Node, `config/index.js` loads **`tests/fixtures/user.js`** instead of your
`config/user.js`, so the suite behaves the same on every machine, with or without your
settings. The fixture has the same settings as `config/user.example.js`, with fuller
lists and made-up values; a test keeps the shapes in step. Set `HS2_USER_CONFIG` to a
settings file to run the suite against that file instead.

**A green suite is not enough.** It has passed in full while the config was completely
dead, every hotkey unbound, because the failure was a name only the Hammerspoon runtime
resolves. Always run the smoke test against the running app as well:

```bash
npm run smoke                 # probe the running app over hs2
npm run smoke -- --relaunch   # quit and reopen Hammerspoon 2 first (needed after editing init.js)
npm run smoke -- --update     # accept the current hotkeys as the new snapshot
```

It fails when `init.js` didn't reach its last line, when anything logged a warning or
error during the load, when a Spoon or controller is down, or when a hotkey in
`scripts/smoke-hotkeys.json` is missing. When the load stopped partway it prints the
exception and line:

```
  ✗ cause: TypeError: hs.loadSpoon is not a function. …
    at @file:///Users/you/.config/Hammerspoon2/init.js:51:31
```

Exit status: 0 pass, 1 a check failed, 2 the app couldn't be reached. After adding or
removing a chord, run `--update` and commit the snapshot.

## Publishing

This repository is published from a private one with `npm run export`
(`scripts/export-public.cjs`). The export takes a committed version and leaves out
your settings and private notes; Markdown between `<!-- private -->` and
`<!-- /private -->`, and code lines from `// <private>` to `// </private>`, are removed
too. `publicExport` in `config/user.js` names more files to leave out (`exclude`) and
words no published file may contain, in any letter case (`privateWords`). It then checks the result and commits it to a
clone of the public repository as "Sync <version>":

```bash
npm run export -- --dry-run                                  # check only
npm run export -- --to ~/work/code/hammerspoon2-public       # commit there
npm run export -- --to ~/work/code/hammerspoon2-public --push
```

It stops before committing if:
- any exported file contains a value from `config/user.js` (Wi-Fi names, IP ranges,
  Jump To URLs), your home folder, your git email, or a private git host
- any exported file contains one of `publicExport.privateWords`, in any letter case
  (`scripts/personal-strings.cjs`);
- a public doc still names a file that isn't exported;
- the test suite fails in the exported copy.

The public repository's history is only these syncs. Change things here and export
again; changes made in the public copy are overwritten by the next sync.

## Writing a Spoon for this config

Follow `docs/spoons-guide.md` in the Hammerspoon 2 source, plus three rules:

1. **Self-contained.** Implementation in `lib/`, and no `require()` may resolve outside
   the bundle. Anything config-specific, such as action bodies or how a Wi-Fi name maps
   to a location, is injected by the caller. `ModalMgr.spoon2` and
   `WiFiTransitions.spoon2` are the worked examples.
2. **Inert on load.** `hs.spoons.load()` calls `init()` straight away, before `init.js`
   can check anything, so `init()` must touch nothing. Side effects go in `start()`.
3. **Load it by its full directory name.** `hs.spoons.load()` takes the literal folder
   name and does not add `.spoon2`: it is `hs.spoons.load("GridCraft.spoon2")`, never
   `hs.spoons.load("GridCraft")`. Spoons load before any hotkey is registered, so a wrong
   name kills the whole config, not one feature. The self-contained test checks every
   `hs.spoons.load()` argument against the directory, and fails on `hs.loadSpoon()`,
   which Hammerspoon 2 0.0.17 removed.
