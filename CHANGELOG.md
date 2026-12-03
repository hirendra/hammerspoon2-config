# Changelog

Each version is a git tag. New features bump the minor version; fixes and removals
bump the patch.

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

- `npm run export` removes code between `// <private>` and `// </private>` lines, as it already did for Markdown between `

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
