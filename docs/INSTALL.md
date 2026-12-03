# Installing

## Requirements

| Need | Why |
|---|---|
| macOS with [Hammerspoon 2](https://github.com/cmsj/Hammerspoon2) | Runs the config. Tested on 1.0.0-beta.4. |
| [Karabiner-Elements](https://karabiner-elements.pqrs.org) | Turns Caps Lock into Hyper and Tab into Super (below). |
| [Node.js](https://nodejs.org) 22 or later | Only for `npm test` and `npm run smoke`; the config itself runs inside Hammerspoon 2. |
| The `hs2` command-line tool | Used by the smoke test. It ships inside the app: `ln -s "/Applications/Hammerspoon 2.app/Contents/MacOS/hs2" /usr/local/bin/hs2`. |

### Optional apps

Each of these powers a few cards or keys. Without it, those cards fail with a
notification and everything else keeps working; edit or remove them in
`config/user.js` (see [CONFIGURE.md](CONFIGURE.md)).

| App | Used by |
|---|---|
| Keyboard Maestro | Do Not Disturb (Hyper+0), VPN connect and disconnect, Sonos thumbs up/down, the MailMate mailbox and screen actions in Super+A, and Scrolling Capture in Hyper+A (`kmtrigger://` macros in `config/user.js`) |
| CleanShot X | The Scrolling Capture card, through its Keyboard Maestro macro |
| [Bunch](https://bunchapp.co) | Jump To entries that open a Bunch (`bunch`) |
| Thaw | The Hyper+' menu-bar grid ([THAW.md](THAW.md)) |
| [zoxide](https://github.com/ajeetdsouza/zoxide) | The frequently used folders in Hyper+\ |
| [Espanso](https://espanso.org) | Super+/ and the Espanso cards in Hyper+A |
| Hookmark | The two Hookmark cards in Hyper+A |
| Spark (with its `spark` command-line tool at `/usr/local/bin/spark`), DEVONthink and Things | The Super+A actions in Spark Mail that file a message in DEVONthink or make a Things task |
| A Sonos control script at `~/scripts/sonos.py` | Sonos play/pause and skip at home (Hyper+9) |
| Squeezebox (Logitech Media Server) and a control script at `~/scripts/squeezebox.py` (`paths.squeezebox`) | The music controls at work: play/pause, skip, thumbs up/down and Now Playing |
| A Talon toggle script at `~/scripts/talon_toggle.sh` (`paths.talon_toggle`) | Hyper+0 `t` |
| Pandora and Apple Music | The music controls away from home and work: Apple Music when it is running, Pandora otherwise |
| `~/scripts/safari2things2.scpt` (`paths.safari_things`) | The Add to Things action in Super+A when Safari is in front |
| Google Chrome | Jump To entries that switch to a Chrome tab (`chromeTab`) |
| FortiClient and Tailscale | The VPN toggle, and Tailscale DNS following the VPN |
| BetterTouchTool | The SideNotes and BTT widget cards |
| Talon | Calls `hammerspoon2://jumpto` from voice commands |

## Hyper and Super keys

Most chords use **Hyper** (Cmd+Shift+Ctrl+Alt) or **Super** (Cmd+Ctrl+Alt). Add these
two rules to Karabiner-Elements (Complex Modifications, then Add your own rule):

```json
{
  "description": "Caps Lock to Hyper; F19 when tapped alone",
  "manipulators": [{
    "type": "basic",
    "from": { "key_code": "caps_lock", "modifiers": { "optional": ["any"] } },
    "to": [{ "key_code": "left_shift", "modifiers": ["left_command", "left_control", "left_option"] }],
    "to_if_alone": [{ "key_code": "f19" }]
  }]
}
```

```json
{
  "description": "Tab to Super when held",
  "manipulators": [{
    "type": "basic",
    "from": { "key_code": "tab", "modifiers": { "optional": ["any"] } },
    "to": [{ "key_code": "left_control", "modifiers": ["left_command", "left_option"] }],
    "to_if_alone": [{ "key_code": "tab" }]
  }]
}
```

A lone tap of Caps Lock sends F19, which opens the Help grid. GridTile listens on
F18; the author's Karabiner setup sends F18 for a double tap of F3, but any key that
sends F18 works.

## Install

1. **Get the code** and link it where Hammerspoon 2 looks for its config:

   ```bash
   git clone https://github.com/hirendra/hammerspoon2-config ~/work/code/hammerspoon2
   ln -s ~/work/code/hammerspoon2 ~/.config/Hammerspoon2
   ```

   If `~/.config/Hammerspoon2` already exists, move it aside first. Any folder works
   in place of `~/work/code/hammerspoon2`; the symlink is what matters.

2. **Add your settings:**

   ```bash
   cd ~/work/code/hammerspoon2
   cp config/user.example.js config/user.js
   ```

   Then edit `config/user.js`: at least your Wi-Fi names and your app launchers. Every
   setting is described in [CONFIGURE.md](CONFIGURE.md). You can skip this step to try
   the config with placeholder values first.

3. **Grant permissions.** Open Hammerspoon 2 and allow, in System Settings › Privacy &
   Security:
   - **Accessibility**: for hotkeys, keystrokes, window moves and Alt+S.
   - **Automation**: macOS asks the first time a card scripts Safari, Chrome,
     System Events, Hookmark or Finder. Allow each one you use.

4. **Start it and check the load:**

   ```bash
   npm run smoke -- --relaunch
   ```

   This quits and reopens Hammerspoon 2, then checks that `init.js` loaded to the end
   without errors, that every Spoon started and that every expected hotkey is
   registered:

   ```
   Hammerspoon 2 1.0.0-beta.4 (1368) · load 356 ms · 48 hotkeys · 12 Spoons
   ✓ smoke test passed
   ```

   The hotkey list it checks is the author's (`scripts/smoke-hotkeys.json`). If you
   changed the launchers, run `npm run smoke -- --update` once to accept your own.

5. **Try it:** tap Caps Lock on its own to see every chord.

## When something doesn't start

- **Read the console.** Every feature that can't start logs one line saying why,
  for example `Hammerspoon 2 Audio grid remains inactive: Hyper+Q is already
  registered…`. Open it from the Hammerspoon 2 menu-bar icon, or Hyper+X then `/`.
- **Run the smoke test.** `npm run smoke` names each failed check. If `init.js`
  stopped partway, it prints the error and the line.
- **A chord is already taken.** Before binding, the config checks that macOS and other
  Hammerspoon 2 hotkeys don't already own a chord. When one does, that feature stays
  off and the rest load. Free the chord, or change it: launcher and card keys are in
  `config/user.js`, and the chords that open each grid are in `init.js`.
- **After editing `init.js`,** relaunch with `npm run smoke -- --relaunch` rather than
  calling `hs.reload()`, which has terminated the app.
  Edits to other files take effect on the next relaunch or Hyper+A then `x`.

## Updating

```bash
cd ~/work/code/hammerspoon2 && git pull
npm test && npm run smoke -- --relaunch
```

If a new version adds a setting, `npm test` fails with the setting your `user.js` is
missing; copy it across from `config/user.example.js`. See [CHANGELOG.md](../CHANGELOG.md).
