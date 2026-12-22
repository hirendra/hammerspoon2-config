# Hammerspoon 2 configuration

A keyboard-driven macOS setup for [Hammerspoon 2](https://github.com/cmsj/Hammerspoon2),
written in JavaScript. One modifier key (Hyper, on Caps Lock) opens apps, menus of
actions and window layouts; a second (Super, on Tab) holds app-specific actions.

It started as a long-running Hammerspoon 1 Lua config and was rewritten for
Hammerspoon 2's `hs` runtime. Everything personal (networks, apps, sites, scripts)
lives in one settings file, so you can run it with your own values.

![The Help grid: every chord on one screen](docs/images/help-grid.png)

*Tap Caps Lock on its own for the Help grid: every Hyper key, then the Super, Alt and
other chords. The app cards come from the launchers in `config/user.js`, so yours show
your own apps.*

## What it does

- **App launchers.** Hyper+letter opens or focuses an app; Hyper+X holds a second set
  and the Help grid (tap Hyper) shows them all.
- **Action grids.** Hyper+A (actions: scripts, folders, Caffeinate, Jump To, lock,
  VPN), Hyper+N (notes), Hyper+0 (system toggles: mute, dark mode, Do Not Disturb),
  Hyper+Q (audio devices and volume), Hyper+' (menu-bar items through Thaw) and
  Hyper+\ (folders, from zoxide).
- **Windows.** Hyper+arrows snaps the front window to halves, thirds and two-thirds;
  Cmd+Ctrl+Left/Right moves it to the next display; Hyper+R is a resize grid;
  Hyper+8 saves and restores whole-desktop layouts.
- **Jump To.** Hyper+J switches to a Safari or Chrome tab, a web page or a Bunch,
  and the same targets work from `hammerspoon2://jumpto?target=…` (Talon, Stream Deck).
- **Browser tabs.** Super+T lists every open Chrome and Safari tab; type a few letters
  of the title or address and press Return to switch to it.
- **Show keys.** Super+K puts the keys you press on screen for recordings, chords by
  name (Hyper+B · Chrome); press it again to hide them.
- **Clipboard history.** Super+V shows recent copies, text and images, as a grid with
  a letter per entry; the letter copies that entry again, and `0` clears the history.
- **Help.** Tap Caps Lock on its own for a cheat sheet of every chord; Alt+S lists
  the front app's menu shortcuts.
- **Location.** Wi-Fi decides whether you're at home, at work or away: the music
  keys drive Sonos, Squeezebox, or Apple Music or Pandora when away, to match, and the macOS firewall turns on
  away from home and work.

The full list is in [docs/HOTKEYS.md](docs/HOTKEYS.md).

## Quick start

You need macOS, Hammerspoon 2 and Karabiner-Elements (for the Hyper and Super keys).
[docs/INSTALL.md](docs/INSTALL.md) has the details; in short:

```bash
git clone https://github.com/hirendra/hammerspoon2-config ~/work/code/hammerspoon2
ln -s ~/work/code/hammerspoon2 ~/.config/Hammerspoon2
cd ~/work/code/hammerspoon2
cp config/user.example.js config/user.js      # then edit it
npm run smoke -- --relaunch                   # start the app and check the load
```

Without `config/user.js` the config still loads, using the placeholder values in
`config/user.example.js`. Features whose app or script you don't have log why and
stay off; nothing else is affected.

## Documentation

| Read | For |
|---|---|
| [docs/INSTALL.md](docs/INSTALL.md) | Requirements, Karabiner rules, permissions, first run |
| [docs/CONFIGURE.md](docs/CONFIGURE.md) | Every setting in `config/user.js`, with examples |
| [docs/HOTKEYS.md](docs/HOTKEYS.md) | Every chord, grid and `hammerspoon2://` URL |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the code is laid out, Spoons, tests and the smoke test |
| [CHANGELOG.md](CHANGELOG.md) | What changed in each version |
| [docs/THAW.md](docs/THAW.md) | How the Hyper+' menu-bar grid talks to Thaw |

## How it was built

Everything here was done using AI coding agents,
[Claude](https://www.anthropic.com/claude) and [Codex](https://openai.com/codex): the
rewrite from Hammerspoon 1's Lua, the code, the Spoons, the tests and this
documentation.

## Licence

[MIT](LICENSE). Copy it, change it, make it yours.

## Status

The repository is public at
[github.com/hirendra/hammerspoon2-config](https://github.com/hirendra/hammerspoon2-config).
It is published from a private working copy, with the personal settings left out, and
each release replaces its contents. Issues and suggestions are welcome; pull requests
can't be merged as they are, but a change they propose can be carried over by hand.

This is a working personal setup, used daily, not a packaged product. Hammerspoon 2
itself is in beta (tested here on 1.0.0-beta.5), and its APIs still change between
releases.
