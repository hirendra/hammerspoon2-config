'use strict';

// Example personal settings. Copy this file to config/user.js and fill in your own
// values; config/user.js is used instead of this file whenever it exists. Every key
// below must be present (the test suite checks both files have the same shape), but
// a list can be empty and a path can point at something you don't have: the feature
// that needs it logs why and stays off.
//
// `home` is your home folder, for building paths.
module.exports = ({ home }) => ({
  // Where you are decides which music player the music keys drive (Sonos at home,
  // Squeezebox at work, Pandora elsewhere) and whether the firewall is turned on.
  // Wi-Fi names are checked first; the IP ranges are the fallback when the Wi-Fi
  // name can't be read.
  location: {
    wifiSSIDs: { home: ['MyHomeWiFi'], work: ['MyOfficeWiFi'] },
    ipRanges: { home: /^192\.168\.1\./, work: /^10\.0\./ },
  },

  // Command-line tools.
  tools: {
    tailscale: '/usr/local/bin/tailscale',
    zoxide: '/opt/homebrew/bin/zoxide',
  },

  // Scripts the grids run.
  paths: {
    scripts: `${home}/scripts`,
    safari_things: `${home}/scripts/Safari to Things.scpt`,
    // Squeezebox at work (Hyper+9, music URLs): --playorpause, --skip_forward,
    // --thumbs_up, --thumbs_down, --track and --album.
    squeezebox: `${home}/scripts/squeezebox.py`,
    // Hyper+0 t: turns Talon's speech and microphone on or off.
    talon_toggle: `${home}/scripts/talon_toggle.sh`,
  },

  // Fixed folders in the Folders grid (Hyper+\) and the Actions grid. The rest of
  // the Folders grid comes from zoxide, refreshed every `folderRefreshSeconds`.
  folders: {
    comics: `${home}/Pictures`,
    downloads: `${home}/Downloads`,
    code: `${home}/code`,
    desktop: `${home}/Desktop`,
  },
  folderRefreshSeconds: 300,

  // Keyboard Maestro macros, as kmtrigger:// URLs.
  keyboardMaestro: {
    vpn_disconnect: 'kmtrigger://macro=VPN%20Disconnect',
    vpn_connect: 'kmtrigger://macro=VPN%20Connect',
    dnd_toggle: 'kmtrigger://macro=Toggle%20Do%20Not%20Disturb',
    // Super+A in MailMate: switch mailbox, select or delete a screen of messages.
    // A macro name works; use its UUID (Copy as › Copy UUID) if the name isn't unique.
    mailmate: {
      asUnread: 'kmtrigger://macro=Switch%20to%20AS%20unread',
      dnUnread: 'kmtrigger://macro=Switch%20to%20DN%20unread',
      gmailUnread: 'kmtrigger://macro=Switch%20to%20gmail-hhg%20unread',
      dnNewsletter: 'kmtrigger://macro=Switch%20to%20newsletter',
      listNewsletter: 'kmtrigger://macro=Switch%20to%20List%20Newsletter',
      nlUnread: 'kmtrigger://macro=Switch%20to%20NL%20unread',
      selectScreen: 'kmtrigger://macro=Select%20Screen%20of%20messages',
      deleteScreen: 'kmtrigger://macro=Delete%20Screen%20of%20messages',
    },
  },

  // Apps the Notes grid opens, and the ones checked at load.
  apps: {
    safari: 'com.apple.Safari', devonthink: '/Applications/DEVONthink.app',
    things: '/Applications/Things3.app', hammerspoon: '/Applications/Hammerspoon 2.app',
  },

  // Hyper+key opens an app. `app` is the app's name or path; `id` a bundle ID.
  launchers: {
    primary: [
      { key: 'b', name: 'Chrome', app: 'Google Chrome' },
      { key: 'f', name: 'Finder', app: 'Finder' },
      { key: 'm', name: 'Messages', app: 'Messages' },
      { key: 's', name: 'Safari', app: 'Safari' },
      { key: 't', name: 'Terminal', app: 'Terminal' },
    ],
    // The Hyper+X Xtra Apps grid.
    secondary: [
      { key: 'm', name: 'Music', app: 'Music' },
      { key: 'p', name: 'Photos', app: 'Photos' },
      { key: 'y', name: 'System Settings', id: 'com.apple.systempreferences' },
    ],
    // Hyper keys used by something else, listed so they aren't reassigned.
    reserved: {
      '0': 'System Toggles grid', '8': 'Window arrangements', '9': 'Music modal', a: 'Actions grid',
      q: 'Audio grid', n: 'Notes modal', x: 'Extra apps grid', "'": 'Thaw menu-bar items',
      '\\': 'Folders grid', j: 'Jump To grid', r: 'Window Resize grid', '`': 'Clear Notifications',
    },
    // The bottom row of the Xtra Apps grid (Hyper+X): `app` cards, or the built-in
    // `console` card that opens the Hammerspoon 2 console.
    extraRow: [
      { key: '/', name: 'Console', icon: 'bundle:net.tenshu.Hammerspoon-2', builtin: 'console' },
    ],
  },

  // Actions grid (Hyper+A), row by row. Each card does one of:
  //   script: '/path'           run a script
  //   command: [exe, ...args]   run a command
  //   url: '…'                  open a URL, e.g. a kmtrigger:// Keyboard Maestro macro
  //   builtin: '<id>'           one of hookmarkCopy, hookmarkHook, music, caffeinate,
  //                             folders, exportShortcuts, jumpTo, lockScreen,
  //                             vpnToggle, reload, keyDisplay
  // `icon`: 'phosphor:<name>', 'image:/path.png', 'bundle:<id>' or an app path.
  actionsGrid: [
    [
      { key: '5', name: 'Music', icon: 'phosphor:music-note-fill', builtin: 'music' },
      { key: 'c', name: 'Caffeinate', icon: 'phosphor:coffee-fill', builtin: 'caffeinate' },
      { key: 'f', name: 'Folders', icon: 'phosphor:folder-open-fill', builtin: 'folders' },
      { key: 'j', name: 'Jump To Sites', icon: 'phosphor:rocket-launch-fill', builtin: 'jumpTo' },
    ],
    [
      { key: 'd', name: 'Change Desktop', icon: 'phosphor:desktop-duotone', script: `${home}/scripts/set_random_desktop.sh` },
      { key: 'h', name: 'Export Shortcuts HTML (Partial)', icon: 'phosphor:file-html', builtin: 'exportShortcuts' },
      { key: 'l', name: 'Lock Screen', icon: 'phosphor:lock', builtin: 'lockScreen' },
      { key: 'k', name: 'Show Keys', icon: 'phosphor:keyboard-fill', builtin: 'keyDisplay' },
      { key: 'x', name: 'Hammerspoon reload', icon: '/Applications/Hammerspoon 2.app', builtin: 'reload' },
    ],
  ],

  // Notes grid (Hyper+N), row by row. Each card does one of:
  //   keys: 'cmd+shift+ctrl+n'  press a shortcut, then show `notice`
  //   app: 'Name'               open or focus an app
  //   url: '…'                  open a URL, then show `notice`
  //   builtin: '<id>'           clearClipboard, or researchMode (Safari + DEVONthink)
  notesGrid: [
    [
      { key: 'n', name: 'Open Notes', icon: '/System/Applications/Notes.app', app: 'Notes' },
      { key: 'c', name: 'Clear Clipboard for Capture', icon: 'phosphor:clipboard', builtin: 'clearClipboard' },
    ],
  ],

  // Jump To (Hyper+J), in grid order, five per row. Each entry opens one of:
  //   safariTab: N        tab N of Safari's front window
  //   chromeTab: 'text'   the first Chrome tab whose web address contains text
  //   fallbackUrl: 'url'  with chromeTab: opened instead when no Chrome tab matches
  //   url: '…'            a web page
  //   bunch: 'name'       a Bunch
  // `target` is the name used by hammerspoon2://jumpto?target=… . `icon` is a
  // Phosphor icon name. `{ key, empty: true }` leaves a slot blank.
  jumpTo: [
    { key: '1', name: 'First Safari tab', target: 'safari-1', icon: 'globe', safariTab: 1 },
    { key: 'e', name: 'Example', target: 'example', icon: 'globe', url: 'https://example.com/' },
    { key: 'm', name: 'Google Meet', target: 'google-meet', icon: 'video-camera', chromeTab: 'meet.google.com', fallbackUrl: 'https://meet.google.com' },
  ],

  // Menu-bar items in the Thaw grid (Hyper+'), five per row. `item` is the name
  // Thaw reports; `icon` is an app path or `phosphor:<name>`.
  menuBar: {
    columns: 5,
    items: [
      { key: '1', item: 'Siri', name: 'Siri', icon: 'phosphor:microphone-bold' },
      { key: '2', item: 'Time Machine', name: 'Time Machine', icon: '/System/Applications/Time Machine.app' },
    ],
  },

  // Which browser opens a clicked link, when Hammerspoon 2 is the default browser
  // (see docs/CONFIGURE.md). The first rule whose `hosts` match the link's host wins;
  // a host matches itself and every subdomain ('google.com' covers docs.google.com).
  // Anything else opens in `fallback`. Values are app bundle IDs.
  browsers: {
    fallback: 'com.apple.Safari',
    rules: [
      { name: 'Google', bundle: 'com.google.Chrome', hosts: ['google.com', 'googleusercontent.com', 'goo.gl', 'g.co'] },
    ],
  },

  // Clipboard history at Super+V (Spoons/Clipboard.spoon2): a grid with a key per
  // entry, newest first. `dir` holds history.json and copied images; keep it outside
  // this repository. `size` is how many entries are kept, 1 to 26. `pasteOnSelect`
  // also pastes the picked entry into the app you were in.
  clipboardHistory: {
    enabled: true,
    dir: `${home}/Library/Application Support/Hammerspoon 2/clipboard-history`,
    size: 20,
    pasteOnSelect: true,
    // Alt+V types the clipboard's text as keystrokes, for fields that block pasting.
    // Works on copies the history skips (password managers); nothing is recorded.
    typeMods: ['alt'],
    typeKey: 'v',
    typeChord: 'Alt+V',
  },

  // Bluetooth battery. Super+B shows this Mac, each live device, and the last level of
  // devices not connected now (kept in `dir`, outside this repository). A notification
  // fires once when a live device is at or under `lowPercent` (0 turns the alerts off),
  // checked on connect and every `checkMinutes`. `icons` picks a device's glyph where its
  // name doesn't say what it is: [name, kind] pairs, kind one of mac, earbuds, case,
  // headphones, mouse, trackpad, keyboard, phone, tablet, watch, device.
  bluetoothBattery: {
    lowPercent: 20,
    checkMinutes: 15,
    dir: `${home}/Library/Application Support/Hammerspoon 2/bluetooth-battery`,
    icons: [['My Phone', 'phone']],
  },

  // Super+T: a searchable list of every open tab in these browsers. Use the
  // application names; Safari has its own scripting, any other is driven as Chromium
  // (Chrome, Brave, Edge, Arc). A browser that isn't running is skipped, never launched.
  browserTabs: {
    browsers: ['Google Chrome', 'Safari'],
  },

  // `npm run export` (the public copy): `exclude` lists more files to leave out;
  // `privateWords` are words no published file may contain, in any letter case. Wrap
  // code that uses them in `// <private>` … `// </private>` lines, and Markdown in
  // `<!-- private -->` … `<!-- /private -->`.
  publicExport: {
    exclude: [],
    privateWords: [],
  },
});
