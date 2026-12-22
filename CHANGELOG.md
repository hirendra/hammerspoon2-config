# Changelog

Each version is a git tag. New features bump the minor version; fixes and removals
bump the patch.

## 1.26.0 — 2026-12-22

- Show Keys: Super+K (or Hyper+A, K) shows the keys you press at the bottom left of the
  screen, for recordings. Chords appear by name with what they do (`Hyper+B · Chrome`,
  `Super+T · Browser tabs`); typing runs together on one line; it sees chords that
  Hammerspoon's own hotkeys handle. Press again to hide. Keys typed into password
  fields are hidden by macOS.
- The public export no longer strips `<!-- private -->` markers that are written inside
  backticks as text, which had cut passages out of the published CHANGELOG and
  ARCHITECTURE.md.

## 1.25.5 — 2026-12-03

- The README says how it was built: everything was done using Claude and Codex.

## 1.25.4 — 2026-12-03

- The README says the repository is public, how it is published, and that it is
  tested on Hammerspoon 2 1.0.0-beta.5.

## 1.25.3 — 2026-12-03

- Tests and the test settings use made-up device and site names instead of real ones.

## 1.25.2 — 2026-12-03

- Cmd+Shift+, (open System Settings) is removed, with its Help card.
- The README shows the Help grid (`docs/images/help-grid.png`).

## 1.25.1 — 2026-12-03

- `npm run export` removes code between `// <private>` and `// </private>` lines, as it already did for Markdown between `<!-- private -->` markers. `publicExport` in `config/user.js` lists more files to leave out (`exclude`) and words no published file may contain, in any letter case (`privateWords`); the export refuses to publish if one is left.

## 1.25.0 — 2026-12-03

- Super+T: a searchable list of every open Chrome and Safari tab. Every word typed must match the title, address or browser, in any order, and letters in order also match (`ntbk` finds NotebookLM); domain and word-start matches rank first. Return switches to the tab and brings its window forward; right-click a row to copy its address or a Markdown link, or close the tab. The list shows at once from the last one fetched and is refreshed in the background; browsers that aren't running are never launched. `browserTabs.browsers` in `config/user.js` lists the browsers (Brave, Edge or Arc work by name).

## 1.24.3 — 2026-12-03

- Opening a grid closes any other grid that is open. Pressing a Hyper chord while the Help grid (or any grid) was showing opened a second grid on top, and its keys collided with the first's: the console logged "hs.hotkey: Failed to register hotkey (error -9878)" once per shared key.

## 1.24.2 — 2026-12-03

- `launchers.reserved` in `config/user.js`: Hyper+Q is listed as the Audio grid (it said Help grid), and Hyper+R (Window Resize) and Hyper+` (Clear Notifications) are added.

## 1.24.1 — 2026-12-03

- The Help grid builds its app cards from `launchers.primary` in `config/user.js`, so every Hyper app launcher is shown: Messages (Hyper+M) and Zulip (Hyper+Z) were missing. It also gains cards for Hyper+Arrows (snap window), Cmd+Ctrl+←/→ (window to next screen), Cmd+Shift+, (System Settings) and F18 (Grid Tile).
- A test checks that the Help grid accounts for every hotkey in `scripts/smoke-hotkeys.json`, so a new chord without a Help card fails `npm test`.

## 1.24.0 — 2026-12-02

- Squeezebox at work runs `squeezebox.py` directly (`paths.squeezebox`) for play/pause, skip and thumbs up/down, not Keyboard Maestro macros that clicked in the Squeezebox Server window. Hyper+9, the Actions grid's Music card and the `hammerspoon2://music` URLs your Stream Deck uses all follow. Now Playing (`i`) works at work too.
- Hyper+0 `t` runs `talon_toggle.sh` directly (`paths.talon_toggle`) and plays Pop; the `keyboardMaestro.talon_toggle` setting is gone. The Keyboard Maestro "Talon Toggle" macro runs the same script for the Stream Deck.

## 1.23.0 — 2026-12-02

- Jump To: Chrome tab entries no longer go through Alfred. Hammerspoon finds the first Chrome tab whose web address contains the entry's text, makes it the active tab and brings its window to the front; it no longer presses Return afterwards, and Chrome is never launched for it. Alfred's Browser Tabs workflow and its `chrome_tab` trigger are no longer needed.
- Hyper+0 `n` (Clear Notifications) uses the same native clearer as Hyper+`, not a Keyboard Maestro macro; the `keyboardMaestro.clear_notifications` setting is gone.
- `docs/INSTALL.md` lists every app and script the config relies on, adding CleanShot X, the Spark CLI with DEVONthink and Things, the Sonos script, Squeezebox, Pandora and Apple Music, the Safari → Things script and Chrome.
- `chromeTab` now matches the web address only, not the tab title, so `'Meet'` no longer catches a "Meeting notes" tab. Drive, Meet and NotebookLM use `drive.google.com`, `meet.google.com` and `notebook.google.com`.

## 1.22.1 — 2026-12-02

- Firewall: turning the firewall on or off works again. Hammerspoon 2 runs `hs.osascript` in a helper that cannot show the admin password dialog, so every change failed at once with "The administrator user name or password was incorrect"; the change now runs through `/usr/bin/osascript`, which shows the dialog. Cancelling the dialog now says so.

## 1.22.0 — 2026-12-02

- Music away from home and work: Apple Music when it is running, Pandora otherwise; with both running, whichever Apple Music says is playing. Music is driven through its own AppleScript and is never launched by a key.
- Apple Music: play/pause, next and previous track, thumbs up (favourite, or love on older macOS) and thumbs down (dislike).
- Hyper+9 (and the Actions grid's Music card) gains `b` Previous Track and `i` Now Playing. Now Playing shows the Apple Music track and copies it with a link to its album, looked up in Apple's iTunes Search API; Sonos, Squeezebox and Pandora say it needs Apple Music.

## 1.21.2 — 2026-12-02

- Removed Super+X (the App Launcher grid). It repeated the Help grid and the Hyper+letter keys; Hyper+X (Xtra Apps) is unchanged. The `superAppLauncher` factory is gone with it.

## 1.21.1 — 2026-12-02

- Help grid: every shortcut card now has a coloured badge with an SF Symbol, grouped by kind (system, windows, media, actions, web, Super and Alt shortcuts); the Super, Alt, Space and Tap Hyper cards share two rows' worth of space with shorter two-line labels.
- Hyper+' uses Thaw's own app icon.
- `modules/help-icons.js`: draws the badges; `battery-icons.js` exports `whiteGlyph` and accepts a list of symbol names.

## 1.21.0 — 2026-12-01

- Super+B shows battery levels as a grid (`modules/bluetooth-battery.js`): this Mac
  first, then each live device, then devices not connected now. Every card is a ring
  gauge (`modules/battery-icons.js`) filled to the level and coloured green, amber at or
  under 40% and red at or under the alert threshold, with the device's glyph and the
  percentage inside and its name below. Earbuds get a second card for their case; a
  device not connected now is dimmed and says "last seen 5h ago"; one with no reading
  shows an empty ring. It opens at once and redraws if the refresh finds more.
- `bluetoothBattery.icons` (`[name, kind]` pairs) picks a device's glyph where its name
  doesn't say what it is. Kinds: mac, earbuds, case, headphones, mouse, trackpad,
  keyboard, phone, tablet, watch, device.
- GridCraft: `Icon.fromImage(image)` uses an in-memory `HSImage` as a card icon, and a
  card with no key is no longer padded for one, which shifted the first line of a
  multi-line label off centre.
- Sources: `hs.bluetooth`; `pmset -g accps` (AirPods and their case, even in the case,
  plus Magic accessories), converted from MacRoman because `hs.task` silently drops
  output it cannot decode as UTF-8; and the BLE Battery Service for a connected device
  macOS has no level for, such as an iPhone (a short GATT connection with a timeout,
  retried after 30 minutes if the device has none).
- A notification fires once when a live device is at or under 20%
  (`bluetoothBattery.lowPercent` in config/user.js; 0 turns it off). Checked when a
  device connects and every `checkMinutes` (15). A device alerts again only after it
  has been seen above the threshold. Earbuds go by the lower bud; remembered devices
  never alert.
- Hyper+` dismisses every notification on screen (`modules/notifications.js`). It finds
  banners, alerts and stacks in Notification Center's Accessibility tree and presses
  Close, or Clear All on a stack, then scans again until nothing is left. It never
  presses Accept, Decline or Show Details, and posts nothing when there is nothing to
  clear. Listed in the Help grid.
- `bluetoothBattery.dir` holds `last-seen.json`; keep it outside this repository.

## 1.20.0 — 2026-12-01

- Alt+V types the clipboard's text as keystrokes, for fields that refuse a paste. It
  works on copies the Super+V history skips (password managers) and records nothing.
  Configured by `typeMods`, `typeKey` and `typeChord` in `clipboardHistory`. Listed in
  the Help grid (tap Caps Lock).

## 1.19.1 — 2026-12-01

- Jump To: Alfred is now addressed as Alfred 6 (the AppleScript call said Alfred 5, so
  the Browser Tabs trigger failed with "Cannot find workflow").
- Jump To: an entry with `chromeTab` can set `fallbackUrl`, opened when no Chrome tab
  matches. Google Meet opens `meet.google.com` instead of leaving Alfred open on an
  empty search.
- Removed the DwellClick and Moom entries: the Hyper+3 and Hyper+7 reserved keys, the
  Help grid cards, the Moom launcher and the docs mention.

## 1.19.0 — 2026-11-30

- Super+V clipboard history: each entry remembers the app it was copied from (the
  app in front when the clipboard changed), and a text card shows that app's icon.
  Image cards still show the image. When the app can't be read, the card keeps the
  clipboard icon.

## 1.18.2 — 2026-11-30

- GridCraft: grids open on the screen under the pointer again, using
  `hs.mouse.getCurrentScreen()`. The repeated "displayScreen=mouse is unavailable"
  console warning is gone. If the lookup returns nothing, the grid opens on the
  focused window's screen, as before.

## 1.18.1 — 2026-11-27

- Docs: tested on Hammerspoon 2 1.0.0-beta.4 (README, INSTALL). The smoke test and all
  tests pass on it; no code changes were needed.

## 1.18.0 — 2026-11-25

- Super+A: Open in Chrome (Safari, c) and Open in Safari (Chrome, s) read the front
  tab's address and open it in the other browser themselves. They no longer run the
  Keyboard Maestro macros "Open current url in Chrome" and "Open current url in
  safari". The address goes straight to that browser, so a Google page sent to
  Safari stays in Safari.
- Super+A in MailMate: the mailbox cards (a, n, g, 1, 2, 3) and Select/Delete Screen
  (s, x) run their Keyboard Maestro macros. They were never connected and only showed
  a notice. The macros are new settings under `keyboardMaestro.mailmate`.
- Super+V: clipboard history as a grid (new `Clipboard.spoon2`). Each entry, text or
  image, has a letter, newest first, shown in a badge at the bottom of its card.
  Picking it copies and pastes it (set `pasteOnSelect: false` to only copy); the last
  row (`0`) clears the history. Copies that password managers mark private are
  skipped. It is kept in `clipboardHistory.dir`, outside the repository.
- GridCraft: a grid's configuration can set `keyPosition: "bottom"` to draw each
  card's key as a badge below its description. Other grids are unchanged.

## 1.17.0 — 2026-11-20

- Super+A in Safari: Instapaper (i), Pinboard (p) and DEVONthink (d) click those
  extensions' toolbar buttons by name, exactly as you would (`modules/toolbar-button.js`).
  A button squeezed out of a narrow window is picked from Safari's » menu instead; with
  the toolbar hidden or in full screen, nothing is clicked and a notice says why.
  The old Instapaper script clicked toolbar item 9, which had become AdGuard Mini. The
  `paths.safari_instapaper` and `paths.safari_devonthink` settings are gone.
- Super+A, o in Safari and in Chrome clicks the Obsidian Web Clipper button. In Chrome,
  an extension that isn't pinned is picked from the puzzle-piece Extensions menu.
- Reader View (r) and Save to PDF (s) now work; Save to PDF opens File › Export as PDF….
- Safari's Super+A cards show the icon of the app they hand off to: Instapaper,
  Pinboard (the "bookmarker for pinboard" app), DEVONthink, Obsidian, Things, and
  PDF Expert for Save to PDF.

## 1.16.0 — 2026-11-20

- Clicked links open in the right browser: Google (google.com and its subdomains,
  googleusercontent.com, goo.gl, g.co) in Chrome, everything else in Safari. Rules
  are `browsers` in `config/user.js`; Hammerspoon 2 must be the default web browser.
  See [CONFIGURE](docs/CONFIGURE.md#which-browser-opens-a-link-browsers).

## 1.15.0 — 2026-11-20

- Markdown mode is back and on at load: select text, press Alt+M, pick a format
  (bold, italic, strikethrough, code, auto-link, heading, quote, code block) and it is
  pasted over the selection, as in Hammerspoon 1. It had been ported but never bound,
  and 1.14.1 removed it by mistake.

## 1.14.6 — 2026-11-20

- Bartender is gone: Hyper+5 is no longer reserved for it, and the Help grid no
  longer lists it.

## 1.14.5 — 2026-11-20

- `init.js` tidied: the grid-factory table is a plain object, the app launchers start
  through `startController` like every other feature, and one needless music indirection
  is gone. No change in behaviour.

## 1.14.4 — 2026-11-20

- Clearer names in `modules/grid-config.js`: `gridConfig.ice` is now `gridConfig.thaw`,
  `km_macros` is `keyboardMaestro` (as in `config/user.js`), and `folder_refresh` is
  `folderRefreshSeconds`. Your `config/user.js` is unaffected.
- The shortcut export behind the Actions grid's Export card moved to
  `modules/shortcuts-export.js`.

## 1.14.3 — 2026-11-20

- `modules/system.js` is split into `location.js`, `vpn.js` (with the Tailscale DNS
  watcher) and `firewall.js`; `system.js` re-exports them, so imports are unchanged.
- Removed an unused Wi-Fi watcher wrapper, a never-set location debug flag and the
  `globalThis.myState` write nothing read.

## 1.14.2 — 2026-11-20

- One `notify` helper (`modules/notify.js`) replaces ten copies, and `modules/grid-cards.js`
  gains `requireGridCraft`, `chunkRows` and `isGridAction` in place of the checks and
  helpers each grid repeated. No change in behaviour.

## 1.14.1 — 2026-11-20

- Removed code nothing ran: `modules/actions.js` (an early draft of the Super+A
  actions; Super+A uses `modules/app-actions.js`), the Ice grid `grids/ice.js` (Thaw
  replaced it), the never-bound Alt+M Markdown utility `grids/markdown.js` and its Help
  card, `secureInputStatus()`, and unused helpers in `modules/grid-config.js`.

## 1.14.0 — 2026-11-20

- The Actions grid's Music card (Hyper+A, 5) works. It had always been empty because
  the music players were set up after the grid was built.
- Hyper+9 and that card pick the player when you press a key, so they follow you from
  home (Sonos) to work (Squeezebox) or elsewhere (Pandora) without a reload.

## 1.13.0 — 2026-11-18

- `npm run export` publishes a cleaned copy of a committed version to a public repo:
  it leaves out personal files and `<!-- private -->` blocks, refuses to commit if a
  personal value, a link to an unexported file or a failing test remains, and commits
  "Sync <version>". See [ARCHITECTURE](docs/ARCHITECTURE.md#publishing).
- The test suite runs on `tests/fixtures/user.js` instead of your `config/user.js`, so
  it passes the same on any machine.
- MIT licence.

## 1.12.1 — 2026-11-18

- Removed nine settings nothing read, most carried over unused from Hammerspoon 1:
  `tools.sonosScript`, `paths.home`, `paths.layouts_json`, `keyboardMaestro.things_add`,
  and `apps.chrome`, `apps.brave`, `apps.firefox` and `apps.obsidian`. Delete them from
  your `config/user.js` too (`npm test` names them).
- `apps.hammerspoon` now points at `/Applications/Hammerspoon 2.app` instead of the
  renamed Hammerspoon 1 copy, so the load-time app check looks for the right app.
- `THAW_GRID.md` moved to `docs/THAW.md`.

## 1.12.0 — 2026-11-18

- The Actions (Hyper+A) and Notes (Hyper+N) grid cards, and the bottom row of Hyper+X,
  are now lists in `config/user.js` (`actionsGrid`, `notesGrid`, `launchers.extraRow`).
  A card runs a script, a command, a URL or a shortcut, opens an app, or names a
  built-in card.
- The Help grid skips launcher keys your config doesn't define, instead of failing.
- New guides: [INSTALL](docs/INSTALL.md), [CONFIGURE](docs/CONFIGURE.md),
  [HOTKEYS](docs/HOTKEYS.md) and [ARCHITECTURE](docs/ARCHITECTURE.md), with a shorter
  README and this changelog.
- Script paths such as `paths.random_desktop`, and `keyboardMaestro.scroll_capture`,
  moved into the cards that use them. Copy the new lists from `config/user.example.js`.

## 1.11.0 — 2026-11-18

- All personal settings moved into `config/user.js`, with placeholders in
  `config/user.example.js` used when `user.js` is missing. Jump To is a single list.

## 1.10.2 — 2026-11-18

- Module file names hyphenated (`grid-config.js`, `usage-tracker.js`).

## 1.10.1 — 2026-11-18

- `init.js` reorganised into sections with shared start-up helpers. No change in
  behaviour.

## 1.10.0 — 2026-11-18

- Saved window layouts moved to `~/.hammerspoon2/layouts.json`.

## 1.9.2 — 2026-11-18

- Removed the checks for a running Hammerspoon 1 and the rollback notes.

## 1.9.1 — 2026-11-18

- Removed Drag to Downloads.

## 1.9.0 — 2026-11-18

- Fixed `hammerspoon2://` callers that used old event names. Jump To moved into its own
  module; Hyper+J row 1 is now Reddit, GPT Researcher and Mac Power Users. NotebookLM
  found through Alfred's Browser Tabs workflow.

## 1.8.1 — 2026-11-18

- Dropped Super+W window hints.

## 1.8.0 — 2026-11-17

- The centred-square window cycle moved to `g` in Hyper+R.

## 1.7.0 — 2026-11-17

- Audio grid on Hyper+Q: speaker and mic volume, mute and device choice.

## 1.6.0 — 2026-11-16

- `npm run smoke`: a smoke test against the running app.

## 1.5.1 — 2026-11-16

- Removed the old Hyper+Q Help chord; a lone Hyper tap opens Help.

## 1.5.0 — 2026-11-16

- A lone tap of Hyper (Caps Lock) opens the Help grid.

## 1.4.0 — 2026-11-16

- Alt+S shows the front app's menu shortcuts.

## 1.3.0 — 2026-11-16

- The firewall follows Wi-Fi location. Spoons load through `hs.spoons.load()`.

## 1.2.1 — 2026-11-13

- Each app's own icon shown across the grids; Codex dropped from Hyper+X.

## 1.2.0 — 2026-11-13

- Cmd+Ctrl+Left/Right moves the front window to the next display.

## 1.1.3 — 2026-11-13

- Hyper+A Caffeinate sessions keep the display awake too.

## 1.1.2 — 2026-11-12

- The Tailscale DNS watcher starts at load.

## 1.1.1 — 2026-11-12

- Spark Mail's Super+A actions show the target app's icon.

## 1.1.0 — 2026-11-12

- Super+A actions for Spark Mail.

## 1.0.1 — 2026-11-12

- Recorded that `hs.reload()` survives a clean instance.

## 1.0 — 2026-11-12

- First tagged version of the Hammerspoon 2 rewrite, after GridTile's end-to-end
  verification.
