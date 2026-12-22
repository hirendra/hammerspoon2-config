# Hotkeys and URLs

**Hyper** is Cmd+Shift+Ctrl+Alt, on Caps Lock. **Super** is Cmd+Ctrl+Alt, on Tab.
Both come from Karabiner-Elements ([INSTALL.md](INSTALL.md)).

Tap Caps Lock on its own for the Help grid, which shows all of this on screen. A grid
opens with its chord; press a card's key to run it, or Escape to close.

## Chords

| Chord | Does |
|---|---|
| Caps Lock, tapped alone | Help grid. Tap again or press Escape to close. |
| Hyper+letter or digit | Opens an app from `launchers.primary` in `config/user.js` |
| Hyper+A | Actions grid: scripts, folders, Caffeinate, Jump To, lock, VPN, reload |
| Hyper+` | Dismisses every notification on screen: banners, alerts and stacks (Notification Center's Close and Clear All) |
| Hyper+N | Notes grid: new notes, Obsidian, clear the clipboard, Research Mode |
| Hyper+J | Jump To: tabs, sites and Bunches |
| Hyper+X | Xtra Apps: the second set of apps, plus the Hammerspoon 2 console (`/`) |
| Hyper+0 | System Toggles: speaker and mic mute, VPN, light/dark mode, Dock, Do Not Disturb, clear notifications, Talon, Voice Control, type the browser's link |
| Hyper+Q | Audio: speaker and mic volume (hold to repeat), mute, next or choose a device |
| Hyper+9 | Music controls for the current location's player, chosen at each press (also Hyper+A, 5): `p` play/pause, `b` previous, `f` next, `u`/`d` thumbs up/down, `i` Now Playing (Apple Music: shows the track and copies it with a link to its album) |
| Hyper+8 | Window layouts: restore a saved layout, or save the current one |
| Hyper+R | Window resize grid; `g` cycles centred squares |
| Hyper+' | Menu-bar items, clicked through Thaw |
| Hyper+\ | Folders: four fixed, the rest from zoxide |
| Hyper+arrows | Snap the front window: half, then third, then two-thirds |
| Cmd+Ctrl+Left/Right | Move the front window to the display on that side |
| Super+A | Actions for the front app (Safari, Chrome, Finder, MailMate, Spark Mail) |
| Super+/ | Espanso search |
| Alt+V | Types the clipboard's text as keystrokes (for fields that block paste); never recorded in the history |
| Super+B | Battery gauges: this Mac, each live Bluetooth device (AirPods and case on separate cards), and the last level of devices not connected now, dimmed; Escape closes. Live devices at or under 20% also notify on their own |
| Super+T | Browser tabs: search every open Chrome and Safari tab (words in any order, fuzzy) and switch to one. Right-click a row to copy its address or a Markdown link, or close the tab |
| Super+K | Show keys: the keys you press appear at the bottom left of the screen, for recordings. Chords show what they do (Hyper+B · Chrome); typing runs together on one line. Press again to hide. Also Hyper+A, K |
| Super+V | Clipboard history grid: a letter per entry, newest first, pastes it into the front app (`pasteOnSelect`); `0` clears all |
| Alt+M | Markdown mode: format the selected text (bold, italic, strike, code, link, heading, quote, code block) |
| Alt+S | The front app's menu shortcuts |
| F18 | GridTile overlay (the author sends F18 with a double tap of F3) |

Keys that a grid owns can't also be app launchers. `launchers.reserved` in
`config/user.js` lists Hyper keys owned by other apps (Contexts) so the Help grid shows them.

## Without a chord

| Trigger | Does |
|---|---|
| Menu-bar icon | Coffee: keep the Mac awake |
| Wi-Fi change, and at load | Firewall on away from home and work; off again on return, if Hammerspoon turned it on |
| Fortinet VPN connects or disconnects | Tailscale DNS off while connected, on again after |
| Launch | The Hammerspoon 2 logo fades in and out |

## `hammerspoon2://` URLs

Other apps (Stream Deck, BetterTouchTool, Keyboard Maestro, Talon, Alfred) can drive
the config by opening these URLs, for example `open -g 'hammerspoon2://jumpto?target=reddit'`.
Event names are case-sensitive.

| URL | Does |
|---|---|
| `music?action=<action>` | A music action on the current location's player |
| `soco?action=…`, `squeezebox?action=…`, `pandora?action=…` | The same, for one player: the current location's, and `pandora` for the away player (Apple Music or Pandora) |
| `jumpto?target=<target>` | A Jump To entry, by its `target` in `config/user.js` |
| `layouts?layout=<name>` | Restore a saved window layout |

Music actions are `PlayOrPause`, `SkipForward`, `SkipBackward`, `ThumbsUp` and
`ThumbsDown`, where the player supports them.

## Not active

- **Decided against:** a Cmd+Shift+Ctrl+R reload chord (use Hyper+A then `x`), Super+W
  window hints (Cmd+` and App Exposé cover it) and Hyper+F for centred squares
  (Hyper+F stays with Finder; centred squares are `g` in Hyper+R).
