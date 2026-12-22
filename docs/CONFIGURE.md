# Configuring

Everything personal lives in **`config/user.js`**. The code holds no personal values
of its own; it reads them through `config/index.js`.

- `config/user.example.js` has the same settings with placeholder values. It is used
  only when `config/user.js` doesn't exist. Start by copying it.
- `config/user.js` exports a function that receives `{ home }`, your home folder,
  and returns the settings, so paths can be written as `` `${home}/scripts` ``.
- A `user.js` that exists but is broken (a typo, a bad card) stops the load with the
  error. It never falls back to the example values quietly.
- `npm test` checks that your `user.js` has exactly the settings the example has. After
  an update, it names any setting you need to copy across.

Changes take effect on the next relaunch (`npm run smoke -- --relaunch`) or Hyper+A
then `x`.

## Location: `location`

```js
location: {
  wifiSSIDs: { home: ['MyHomeWiFi'], work: ['MyOfficeWiFi'] },
  ipRanges: { home: /^192\.168\.1\./, work: /^10\.0\./ },
},
```

Where you are is `home`, `work` or `other`. The Wi-Fi name is checked first; the IP
range is the fallback when macOS won't report the Wi-Fi name. It decides:

- **Music.** Hyper+9 and `hammerspoon2://music` drive Sonos at home, Squeezebox at
  work and, elsewhere, Apple Music when it is running or Pandora otherwise (with both
  running, whichever Apple Music says is playing).
- **Firewall.** Away from home and work, the macOS application firewall is turned on
  (macOS asks for your admin password). Back at home or work it is turned off again,
  but only if Hammerspoon turned it on.

## Tools: `tools`

| Setting | Used for |
|---|---|
| `tailscale` | Tailscale DNS follows the Fortinet VPN: off while connected, back on after |
| `zoxide` | The frequently used folders in Hyper+\ |

## Paths and folders: `paths`, `folders`, `folderRefreshSeconds`

| Setting | Used for |
|---|---|
| `paths.scripts` | Checked at load; a missing folder is logged |
| `paths.safari_things` | Super+A in Safari, t: send the page to Things |
| `folders.comics`, `downloads`, `code`, `desktop` | The fixed entries in Hyper+\ (`c`, `d`, `o`, `p`) |
| `folderRefreshSeconds` | How often Hyper+\ re-reads the zoxide list |

## Keyboard Maestro: `keyboardMaestro`

`kmtrigger://` URLs for macros the config runs. Open a macro in Keyboard Maestro and
use **Copy as › Copy Remote Trigger URL**, or write
`kmtrigger://macro=<macro name, URL-encoded>`. When two macros share a name, use the
macro's UUID instead (**Copy as › Copy UUID**): `kmtrigger://macro=<UUID>`.

| Setting | Run by |
|---|---|
| `vpn_connect`, `vpn_disconnect` | The VPN toggle (Hyper+0 `c`, Hyper+A `v`) |
| `dnd_toggle` | Hyper+0 `u` |
| `mailmate.asUnread`, `dnUnread`, `gmailUnread`, `dnNewsletter`, `listNewsletter`, `nlUnread`, `selectScreen`, `deleteScreen` | Super+A in MailMate: `a n g 1 2 3` switch mailbox, `s` and `x` select or delete a screen of messages |

## Apps: `apps`

| Setting | Used for |
|---|---|
| `safari`, `devonthink` | Research Mode in Hyper+N |
| `devonthink`, `things`, `hammerspoon` | Checked at load; a missing app is logged |

## App launchers: `launchers`

```js
launchers: {
  primary: [
    { key: 'b', name: 'Chrome', app: 'Google Chrome' },
    { key: 'y', name: 'System Settings', id: 'com.apple.systempreferences' },
  ],
  secondary: [ { key: 'm', name: 'Music', app: 'Music' }, { key: '6', empty: true } ],
  reserved: { '0': 'System Toggles grid', a: 'Actions grid' },
  extraRow: [ { key: '/', name: 'Console', icon: 'bundle:net.tenshu.Hammerspoon-2', builtin: 'console' } ],
},
```

- **`primary`**: Hyper+`key` opens or focuses the app. `app` is an app name or path;
  `id` is a bundle ID instead. The Help grid shows these.
- **`secondary`**: the Hyper+X grid, six to a row in list order. `{ key, empty: true }`
  leaves a slot blank.
- **`reserved`**: Hyper keys that something else owns, shown in Help so you don't
  reuse them. Don't give a `primary` launcher a key the grids use (`0 8 9 a j n q r x '
  \`); that chord is already taken and the launcher stays off.
- **`extraRow`**: the bottom row of Hyper+X. Cards are `{ key, app }`, the built-in
  `console` card, or empty.

## Jump To: `jumpTo`

Hyper+J, five to a row in list order. Each entry opens exactly one thing:

| Field | Opens |
|---|---|
| `safariTab: 2` | Tab 2 of Safari's front window |
| `chromeTab: 'meet.google.com'` | The first Chrome tab whose web address contains the text (case ignored); its window comes to the front. Chrome is never launched for it. Add `fallbackUrl: 'https://…'` to open that page when no tab matches |
| `url: 'https://…'` | A web page |
| `bunch: 'news'` | A Bunch |

```js
{ key: 'k', name: 'Kagi', target: 'kagi', icon: 'magnifying-glass', url: 'https://kagi.com' },
```

`target` is the name for `hammerspoon2://jumpto?target=kagi`: lowercase letters,
digits and hyphens. `icon` is a Phosphor icon name (below).

## Actions grid: `actionsGrid`

Hyper+A, given row by row as an array of arrays. Each card has a `key`, a `name`, an
`icon` and exactly one action:

| Field | Does |
|---|---|
| `script: '/path/to/script.sh'` | Runs the script |
| `command: ['/opt/homebrew/bin/espanso', 'restart']` | Runs a command with arguments |
| `url: 'kmtrigger://macro=…'` | Opens a URL: a Keyboard Maestro macro, a web page, any app URL |
| `builtin: 'lockScreen'` | A card whose logic lives in code (list below) |

```js
{ key: 'b', name: 'Backup', icon: 'phosphor:cloud-arrow-up', script: `${home}/scripts/backup.sh` },
```

| Built-in | Does |
|---|---|
| `music` | Music controls submenu |
| `caffeinate` | Keep the Mac awake for 15, 30, 60, 120 or 300 minutes |
| `folders` | The Hyper+\ folder list as a submenu |
| `jumpTo` | The Jump To list as a submenu |
| `hookmarkCopy`, `hookmarkHook` | Hookmark: copy a link to the front window; hook the copied link to it |
| `exportShortcuts` | Export the known grids as an HTML page |
| `lockScreen` | Lock the screen |
| `vpnToggle` | Connect or disconnect the VPN |
| `keyDisplay` | Show or hide the keys you press (Super+K) |
| `reload` | Reload Hammerspoon 2 |

## Notes grid: `notesGrid`

Hyper+N, row by row, with the same card shape. The actions differ:

| Field | Does |
|---|---|
| `keys: 'cmd+shift+ctrl+n'` | Presses the shortcut, then shows `notice` |
| `app: 'Drafts'` | Opens or focuses the app |
| `url: 'btt://…'` | Opens the URL, then shows `notice` |
| `builtin: 'clearClipboard'` | Empties the clipboard |
| `builtin: 'researchMode'` | Opens Safari, then DEVONthink |

## Menu-bar items: `menuBar`

The Hyper+' grid, which clicks menu-bar items through Thaw ([THAW.md](THAW.md)).

```js
menuBar: {
  columns: 5,
  items: [ { key: 'f', item: 'Fantastical', name: 'Fantastical', icon: '/Applications/Fantastical.app', aliases: ['Fantastical Helper'] } ],
},
```

`item` is the name Thaw reports for the item; `aliases` are other names it may use.
`icon` is an app path or `phosphor:<name>`.

## Clipboard history: `clipboardHistory`

```js
clipboardHistory: {
  enabled: true,
  dir: `${home}/Library/Application Support/Hammerspoon 2/clipboard-history`,
  size: 20,
  pasteOnSelect: true,
},
```

Super+V opens a grid of what you copied (`Spoons/Clipboard.spoon2`), newest first,
with a letter per entry: `a` is the latest. Picking one copies it to the clipboard
again and moves it to the top. The last row, `0`, clears the history.

- `dir` holds `history.json` and a PNG per copied image. Keep it outside this
  repository.
- `size` is how many entries are kept, 1 to 26 (one per letter). The oldest goes
  first, and its image file with it.
- `pasteOnSelect: true` also pastes the picked entry (Cmd+V) into the app you were in.
- Copies that password managers mark as private or temporary are never recorded.
- `enabled: false` turns Super+V off.

## Battery levels and low-battery alerts: `bluetoothBattery`

```js
bluetoothBattery: {
  lowPercent: 20,
  checkMinutes: 15,
  dir: `${home}/Library/Application Support/Hammerspoon 2/bluetooth-battery`,
  icons: [['My Phone', 'phone']],
},
```

Super+B shows a ring gauge per device: this Mac, each live Bluetooth device (a Magic
mouse or trackpad, AirPods with their case on a card of its own, an iPhone) and, after
them, devices not connected now, dimmed, with their last level and how long ago it was
seen. The ring is green, amber at or under 40% and red at or under `lowPercent`. A level that macOS doesn't give is read from the
device's BLE Battery Service when it has one; a speaker or headset without one says
"no battery info". Escape closes the grid.

- `lowPercent` is the level at or under which a live device notifies, once. It notifies
  again only after it has been seen above that level. `0` turns the alerts off.
- `checkMinutes` is how often levels are checked, besides each time a device connects.
- `dir` holds `last-seen.json`, the remembered levels (dropped after 30 days). Keep it
  outside this repository.
- `icons` is a list of `[name, kind]` pairs for a device whose name doesn't say what it
  is (an iPhone is named whatever you called it). Names match in any case. Kinds: `mac`,
  `earbuds`, `case`, `headphones`, `mouse`, `trackpad`, `keyboard`, `phone`, `tablet`,
  `watch`, `device`. Without a pair, the glyph comes from the name, then the Bluetooth
  device class, and a BLE-only device that reports a battery gets a phone.

## Browser tabs: `browserTabs`

```js
browserTabs: {
  browsers: ['Google Chrome', 'Safari'],
},
```

Super+T opens a chooser of every tab in these browsers. It shows the tabs at once from
the last list it fetched, and swaps in the fresh list, asked of every browser in
parallel, a tenth of a second or so later. The list is first fetched a few seconds
after the config loads, so even the first Super+T has tabs to show. Each word you type must match the
title, the address or the browser's name, in any order; a word can also match by its
letters in order (`ntbk` finds NotebookLM). Domain and word-start matches come first,
then each window's active tab. Return switches to the tab and brings its window
forward. Right-click a row to copy its address or a Markdown link, or to close it.

- `browsers` are application names. `Safari` uses Safari's own scripting; any other is
  driven as Chromium, so Brave, Microsoft Edge or Arc can be added by name. A browser
  that isn't running is skipped, never launched.
- The first use asks for permission for Hammerspoon 2 to control each browser
  (System Settings → Privacy & Security → Automation).

## Which browser opens a link: `browsers`

With Hammerspoon 2 as your default web browser, every http/https link you click
goes through `modules/browser-router.js`. The link opens in the browser of the first
rule whose `hosts` match its host; anything else opens in `fallback`. A host entry
covers itself and every subdomain, so `google.com` covers `docs.google.com` and
`mail.google.com`, but not `notgoogle.com`.

```js
browsers: {
  fallback: 'com.apple.Safari',
  rules: [
    { name: 'Google', bundle: 'com.google.Chrome', hosts: ['google.com', 'googleusercontent.com', 'goo.gl', 'g.co'] },
  ],
},
```

Values are app bundle IDs (`osascript -e 'id of app "Google Chrome"'` prints one). If
the chosen browser can't open a link, it opens in `fallback` and you get a notice.

To turn routing on, make Hammerspoon 2 the default browser: System Settings ›
Desktop & Dock › Default web browser › Hammerspoon 2. To turn it off, pick a real
browser there. While Hammerspoon 2 is quit, clicked links don't open.

## Icons

Wherever a card takes an `icon`:

| Value | Shows |
|---|---|
| `'phosphor:lock'` | A bundled [Phosphor](https://phosphoricons.com) icon. A `-fill`, `-duotone`, `-bold`, `-thin` or `-light` suffix picks that weight. Only icons in `Spoons/GridCraft.spoon2/assets/phosphor/` are bundled; copy others in from `@phosphor-icons/core`, with `currentColor` changed to `#FFFFFF`. |
| `'image:/path/to/icon.png'` | A PNG, JPEG or SVG file |
| `'bundle:com.apple.Safari'` | The icon of the app with that bundle ID |
| `'/Applications/Safari.app'` | The icon of that app |

Jump To's `icon` is the bare Phosphor name (`'globe'`), without the `phosphor:` prefix.

## Not in `config/user.js`

- **Hyper and Super** are `hotkeys.hyper` and `hotkeys.super` in `modules/grid-config.js`.
  They must match your Karabiner rules ([INSTALL.md](INSTALL.md)).
- **The chord that opens each grid** (Hyper+A, Hyper+N…) is in `init.js`.
- **Super+A app actions** (per-app menus for Safari, Chrome, Finder, MailMate and Spark)
  are in `modules/app-actions.js` and `modules/spark-mail.js`.
