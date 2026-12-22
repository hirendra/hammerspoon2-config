'use strict';

// The settings the test suite runs against. Under Node, config/index.js loads this
// file instead of config/user.js, so tests behave the same with or without your own
// settings. It has the same shape as config/user.example.js with fuller lists, so
// the grids have something to build. Keep the values made up.
module.exports = ({ home }) => ({
  // Where you are decides which music player the music keys drive (Sonos at home,
  // Squeezebox at work, Pandora elsewhere) and whether the firewall is turned on.
  // Wi-Fi names are checked first; the IP ranges are the fallback when the Wi-Fi
  // name can't be read.
  location: {
    wifiSSIDs: { home: ['HomeNet', 'HomeNet-5G'], work: ['OfficeNet', 'OfficeNet-Guest'] },
    ipRanges: { home: /^10\.1\./, work: /^10\.2\./ },
  },

  // Command-line tools.
  tools: {
    tailscale: '/usr/local/bin/tailscale',
    zoxide: '/opt/homebrew/bin/zoxide',
  },

  // Scripts the grids run.
  paths: {
    scripts: `${home}/scripts`,
    safari_things: `${home}/scripts/safari2things2.scpt`,
    // Squeezebox at work (Hyper+9, music URLs): --playorpause, --skip_forward,
    // --thumbs_up, --thumbs_down, --track and --album.
    squeezebox: `${home}/scripts/squeezebox.py`,
    // Hyper+0 t: turns Talon's speech and microphone on or off.
    talon_toggle: `${home}/scripts/talon_toggle.sh`,
  },

  // Fixed folders in the Folders grid (Hyper+\) and the Actions grid. The rest of
  // the Folders grid comes from zoxide, refreshed every `folderRefreshSeconds`.
  folders: {
    comics: `${home}/tmp/pod`,
    downloads: `${home}/Downloads`,
    code: `${home}/work/code`,
    desktop: `${home}/Desktop`,
  },
  folderRefreshSeconds: 300,

  // Keyboard Maestro macros, as kmtrigger:// URLs.
  keyboardMaestro: {
    vpn_disconnect: 'kmtrigger://macro=VPN%20Disconnect',
    vpn_connect: 'kmtrigger://macro=VPN%20Connect',
    dnd_toggle: 'kmtrigger://macro=Toggle%20Do%20Not%20Disturb',
    mailmate: {
      asUnread: 'kmtrigger://macro=Show%20Inbox%20A',
      dnUnread: 'kmtrigger://macro=Show%20Inbox%20B',
      gmailUnread: 'kmtrigger://macro=Show%20Inbox%20C',
      dnNewsletter: 'kmtrigger://macro=Show%20News%20A',
      listNewsletter: 'kmtrigger://macro=Show%20News%20B',
      nlUnread: 'kmtrigger://macro=Show%20News%20C',
      selectScreen: 'kmtrigger://macro=Select%20Page',
      deleteScreen: 'kmtrigger://macro=Delete%20Page',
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
      { key: '1', name: '1Password', app: '1Password' },
      { key: '2', name: 'Mattermost', app: 'Mattermost' },
      { key: '4', name: 'MailMate', app: 'MailMate' },
      { key: '6', name: 'Slack', app: 'Slack' },
      { key: 'b', name: 'Chrome', app: 'Google Chrome' },
      { key: 'd', name: 'DEVONthink', app: 'DEVONthink' },
      { key: 'e', name: 'Drafts', app: 'Drafts' },
      { key: 'c', name: 'cmux', app: 'cmux' },
      { key: 'f', name: 'Finder', app: 'Finder' },
      { key: 'g', name: 'Gemini', app: '/Applications/Gemini.app' },
      { key: 'h', name: 'Hermes', app: 'Hermes' },
      { key: 'i', name: 'Ghostty', app: 'Ghostty' },
      { key: 'k', name: 'Keyboard Maestro', app: 'Keyboard Maestro' },
      { key: 'l', name: 'Fantastical', app: 'Fantastical' },
      { key: 'm', name: 'Messages', app: 'Messages' },
      { key: 'o', name: 'Obsidian', app: 'Obsidian' },
      { key: 's', name: 'Safari', app: 'Safari' },
      { key: 't', name: 'Things', app: 'Things3' },
      { key: 'u', name: 'BetterTouchTool', app: 'BetterTouchTool' },
      { key: 'v', name: 'Neovide', app: 'Neovide' },
      { key: 'w', name: 'Whatsapp', app: 'Whatsapp' },
      { key: 'z', name: 'Zulip', app: 'Zulip' },
    ],
    // The Hyper+X Xtra Apps grid.
    secondary: [
      { key: '1', name: 'Gitfox', app: '/Applications/Setapp/Gitfox.app/' },
      { key: '2', name: 'Photos', app: 'Photos' },
      { key: '3', name: 'Docker', app: 'Docker' },
      { key: '4', name: 'Spark Mail', app: 'Spark Mail' },
      { key: '5', name: 'Telegram', app: 'Telegram' },
      { key: '6', empty: true },
      { key: 'a', name: 'Arq', app: 'Arq' },
      { key: 'b', name: 'Buzz', app: 'Buzz' },
      { key: 'c', name: 'Claude', app: 'Claude' },
      { key: 'd', name: 'Discord', app: 'Discord' },
      { key: 'e', name: 'PDF Expert', app: 'PDF Expert' },
      { key: 'f', name: 'Firefox', app: 'Firefox' },
      { key: 'g', name: 'ChatGPT', app: 'ChatGPT' },
      { key: 'h', empty: true },
      { key: 'i', name: 'Signal', app: 'Signal' },
      { key: 'j', name: 'Journal', app: 'Journal' },
      { key: 'k', name: 'Kindle', app: 'Amazon Kindle' },
      { key: 'l', name: 'ForkLift', app: '/Applications/Setapp/ForkLift.app' },
      { key: 'm', name: 'Music', app: 'Music' },
      { key: 'o', name: 'OpenCode', app: '/Applications/OpenCode.app' },
      { key: 'p', name: 'PowerPoint', app: 'Microsoft PowerPoint' },
      { key: 'q', empty: true },
      { key: 'r', name: 'NetNewsWire', app: 'NetNewsWire' },
      { key: 's', name: 'Sonos', app: 'Sonos' },
      { key: 't', name: 'iThoughtsX', app: 'iThoughtsX' },
      { key: 'u', name: 'Ulysses', app: '/Applications/Setapp/Ulysses.app' },
      { key: 'v', name: 'VLC', app: 'VLC' },
      { key: 'w', name: 'Warp', app: 'Warp' },
      { key: 'x', name: 'Excel', app: 'Microsoft Excel' },
      { key: 'y', name: 'System Settings', id: 'com.apple.systempreferences' },
      { key: 'z', name: 'Zoom', app: 'zoom.us' },
    ],
    // Hyper keys used by something else, listed so they aren't reassigned.
    reserved: {
      '0': 'System Toggles grid', '8': 'Window arrangements', '9': 'Music modal', a: 'Actions grid',
      q: 'Audio grid', n: 'Notes modal', x: 'Extra apps grid', "'": 'Thaw menu-bar items',
      '\\': 'Folders grid', j: 'Jump To grid', r: 'Window Resize grid', '`': 'Clear Notifications', space: 'Contexts app',
    },
    // The bottom row of the Xtra Apps grid (Hyper+X): `app` cards, or the built-in
    // `console` card that opens the Hammerspoon 2 console.
    extraRow: [
      { key: '[', app: 'Ollama' },
      { key: ';', empty: true },
      { key: "'", empty: true },
      { key: '/', name: 'Console', icon: 'bundle:net.tenshu.Hammerspoon-2', builtin: 'console' },
      { key: '.', empty: true },
      { key: '\\', empty: true },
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
      { key: '1', name: 'Hook This (Copy Link)', icon: '/Applications/Setapp/Hookmark.app', builtin: 'hookmarkCopy' },
      { key: '2', name: 'Hook To This (Paste Link)', icon: '/Applications/Setapp/Hookmark.app', builtin: 'hookmarkHook' },
      { key: '5', name: 'Music', icon: 'phosphor:music-note-fill', builtin: 'music' },
    ],
    [
      { key: 'c', name: 'Caffeinate', icon: 'phosphor:coffee-fill', builtin: 'caffeinate' },
      { key: 'd', name: 'Change Desktop', icon: 'phosphor:desktop-duotone', script: `${home}/scripts/set_random_img_desktop.sh` },
      { key: 'e', name: 'Espanso Search', icon: '/Applications/Espanso.app', command: ['/opt/homebrew/bin/espanso', 'cmd', 'search'] },
      { key: 'f', name: 'Folders', icon: 'phosphor:folder-open-fill', builtin: 'folders' },
      { key: 'h', name: 'Export Shortcuts HTML (Partial)', icon: 'phosphor:file-html', builtin: 'exportShortcuts' },
    ],
    [
      { key: 'j', name: 'Jump To Sites', icon: 'phosphor:rocket-launch-fill', builtin: 'jumpTo' },
      { key: 'l', name: 'Lock Screen', icon: 'phosphor:lock', builtin: 'lockScreen' },
      { key: 'm', name: 'Mount Network Shares', icon: 'phosphor:hard-drive-duotone', script: `${home}/scripts/mount_shares.sh` },
      { key: 'r', name: 'Espanso Restart', icon: '/Applications/Espanso.app', command: ['/opt/homebrew/bin/espanso', 'restart'] },
    ],
    [
      { key: 'k', name: 'Show Keys', icon: 'phosphor:keyboard-fill', builtin: 'keyDisplay' },
      { key: 's', name: 'Scrolling Screen Capture', icon: '/Applications/Setapp/CleanShot X.app', url: 'kmtrigger://macro=Scrolling%20Capture' },
      { key: 't', name: 'Toggle BTT Widgets', icon: '/Applications/Setapp/BetterTouchTool.app', script: `${home}/scripts/btt_toggle_widgets.sh` },
      { key: 'v', name: 'VPN Connect/Disconnect', icon: '/Applications/FortiClient.app', builtin: 'vpnToggle' },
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
      { key: 'd', name: 'New Note in DEVONthink 4', icon: '/Applications/DEVONthink.app', keys: 'cmd+shift+ctrl+n', notice: 'DEVONthink 4 New Note' },
      { key: 'e', name: 'New Note in Drafts Editor', icon: '/Applications/Drafts.app', app: 'Drafts' },
    ],
    [
      { key: 'n', name: 'New Note in SideNotes', icon: '/Applications/Setapp/SideNotes.app', keys: 'cmd+alt+ctrl+n', notice: 'SideNotes New Note' },
      { key: 'o', name: 'Open Obsidian', icon: '/Applications/Obsidian.app', app: 'Obsidian' },
      { key: 's', name: 'Activate SideNotes', icon: '/Applications/Setapp/SideNotes.app', url: 'btt://trigger_named/?trigger_name=sidenotes', notice: 'SideNotes Activated' },
    ],
    [
      { key: 'c', name: 'Clear Clipboard for Capture', icon: 'phosphor:clipboard', builtin: 'clearClipboard' },
      { key: 'r', name: 'Research Mode', icon: 'phosphor:magnifying-glass', builtin: 'researchMode' },
    ],
  ],

  // Jump To (Hyper+J), in grid order, five per row. Each entry opens one of:
  //   safariTab: N        tab N of Safari's front window
  //   chromeTab: 'text'   the first Chrome tab whose web address contains text
  //   fallbackUrl: 'url'  with chromeTab: opened instead when no Chrome tab matches
  //   url: '…'            a web page
  //   bunch: 'name'       a Bunch
  // `target` is the name used by hammerspoon2://jumpto?target=… (Talon). `icon` is a
  // Phosphor icon name. `{ key, empty: true }` leaves a slot blank.
  jumpTo: [
    { key: '1', name: 'Reddit', target: 'reddit', icon: 'reddit-logo', safariTab: 1 },
    { key: '2', name: 'GPT Researcher', target: 'gpt-researcher', icon: 'magnifying-glass', safariTab: 2 },
    { key: '3', name: 'Mac Power Users', target: 'mac-power-users', icon: 'chat-circle', safariTab: 3 },
    { key: '4', empty: true },
    { key: '5', empty: true },
    { key: 'd', name: 'Google Drive', target: 'google-drive', icon: 'google-drive-logo', chromeTab: 'drive.google.com' },
    { key: 'e', name: 'Solar', target: 'solar', icon: 'sun', url: 'https://solar.example.com/' },
    { key: 'f', name: 'Budget', target: 'budget', icon: 'money', bunch: 'budget' },
    { key: 'h', name: 'Timesheets', target: 'timesheets', icon: 'users', url: 'https://hr.example.com' },
    { key: 'm', name: 'Google Meet', target: 'google-meet', icon: 'video-camera', chromeTab: 'meet.google.com', fallbackUrl: 'https://meet.google.com' },
    { key: 'n', name: 'NotebookLM', target: 'notebooklm', icon: 'notebook', chromeTab: 'notebook.google.com' },
    { key: 'o', name: 'Library', target: 'library', icon: 'book-open', bunch: 'library' },
    { key: 'p', name: 'Investments', target: 'investments', icon: 'chart-line-up', url: 'https://finance.example.com/' },
    { key: 'q', name: 'Local Squeezebox', target: 'squeezebox', icon: 'books', url: 'http://localhost:9000/' },
    { key: 'u', name: 'Forums', target: 'forums', icon: 'chat-circle', bunch: 'forums' },
    { key: 'y', name: 'NAS', target: 'nas', icon: 'hard-drive', url: 'https://nas.example.com:5001/' },
    { key: 'w', name: 'News Sites', target: 'news', icon: 'newspaper', bunch: 'news' },
    { key: 'a', empty: true },
    { key: 'c', empty: true },
  ],

  // Menu-bar items in the Thaw grid (Hyper+'), five per row. `item` is the name
  // Thaw reports; `icon` is an app path or `phosphor:<name>`.
  menuBar: {
    columns: 5,
    items: [
      { key: '1', item: 'Siri', name: 'Siri', icon: 'phosphor:microphone-bold' },
      { key: '2', item: 'Time Machine', name: 'TimeMachine Backup', icon: '/System/Applications/Time Machine.app' },
      { key: '3', empty: true }, { key: '4', empty: true }, { key: '5', empty: true },
      { key: 'a', item: 'Dato', name: 'Dato', icon: '/Applications/Setapp/Dato.app' },
      { key: 'b', empty: true },
      { key: 'c', item: 'CleanShot X', name: 'Cleanshot', icon: '/Applications/Setapp/CleanShot X.app' },
      { key: 'd', item: 'DEVONthink', name: 'DEVONthink', icon: '/Applications/DEVONthink.app' },
      { key: 'e', item: 'Elephas', name: 'Elephas', icon: '/Applications/Setapp/Elephas.app' },
      { key: 'f', item: 'Fantastical', name: 'Fantastical', icon: '/Applications/Fantastical.app', aliases: ['Fantastical Helper'] },
      { key: 'h', item: 'Cardhop', name: 'Cardhop', icon: '/Applications/Cardhop.app' },
      { key: 'i', item: 'iStat Menus', name: 'iStats', icon: '/Applications/Setapp/iStat Menus.app', aliases: ['iStat Menus Menubar'] },
      { key: 'k', item: 'Trickster', name: 'TricKster', icon: '/Applications/Setapp/Trickster.app' },
      { key: 'l', item: 'Lungo', name: 'Lungo/Caffeinate', icon: '/Applications/Setapp/Lungo.app' },
      { key: 'n', item: 'Clock', name: 'Notifications', icon: 'phosphor:bell-ringing-bold' },
      { key: 'o', item: 'HoudahSpot', name: 'HoudahSpot', icon: '/Applications/Setapp/HoudahSpot.app', aliases: ['HoudahSpotHelper'] },
      { key: 'p', item: 'PopClip', name: 'PopClip', icon: '/Applications/Setapp/PopClip.app' },
      { key: 's', item: 'SideNotes', name: 'SideNotes', icon: '/Applications/Setapp/SideNotes.app' },
      { key: 't', item: 'Talon', name: 'Talon', icon: '/Applications/Talon.app' },
      { key: 'u', item: 'Supercharge', name: 'Supercharge', icon: '/Applications/Setapp/Supercharge.app' },
      { key: 'w', item: 'weather', name: 'Weather', icon: '/Applications/Setapp/iStat Menus.app' },
      { key: 'x', item: 'Default Folder X', name: 'DefaultFolderX', icon: '/Applications/Setapp/Default Folder X.app' },
      { key: 'z', item: 'Bunch', name: 'Bunch', icon: '/Applications/Bunch.app' },
    ],
  },

  // Clicked links: Google in Chrome, everything else in Safari (modules/browser-router.js).
  browsers: {
    fallback: 'com.apple.Safari',
    rules: [
      { name: 'Google', bundle: 'com.google.Chrome', hosts: ['google.com', 'googleusercontent.com', 'goo.gl', 'g.co'] },
    ],
  },

  clipboardHistory: {
    enabled: true,
    dir: `${home}/Fixture Support/clipboard`,
    size: 20,
    pasteOnSelect: true,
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
    dir: `${home}/Fixture Support/bluetooth-battery`,
    icons: [['Fixture Phone', 'phone']],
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
