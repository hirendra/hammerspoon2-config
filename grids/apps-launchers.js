"use strict";

// Staged factories only: importing this module creates no grids or hotkeys.
// Startup activates only the explicitly selected roots behind collision guards.
const apps = require("../modules/apps");
function gridAPI(injected) {
  const api = injected || (typeof hs !== "undefined" && hs.spoons && hs.spoons.GridCraft);
  if (!api || !api.Grid || !api.Action) throw new Error("GridCraft v2 API unavailable; inject GridCraft");
  return api;
}
function appRows(list, columns, prefix, api) { return apps.buildGridActions(list, columns, prefix, api); }
function infoAction(api, key, description, hsApi, icon) {
  // Hammerspoon 2 provides notifications here; use them rather than an undocumented alert API.
  if (hsApi && hsApi.notify && typeof hsApi.notify.show === "function") {
    return api.Action.new({ key, description, icon, handler: () => hsApi.notify.show("Keyboard Shortcuts", description) });
  }
  return api.Action.new({ key, description: `${description} (notice unavailable)`, handler: () => console.warn(`[Keyboard Shortcuts] ${description}`) });
}
function tallGridConfig(configModule, api, supplied) {
  // Clone values instead of mutating a caller-owned shared configuration instance.
  const config = configModule.createGridConfig(api);
  if (supplied) config.replace(supplied);
  config.gridMaxHeight = 900;
  return config;
}
function createExtraApps(gridCraft, gridConfig, injectedHs) {
  const api = gridAPI(gridCraft), configModule = require("../modules/grid-config");
  const hsApi = injectedHs || (typeof globalThis !== "undefined" && globalThis.hs);
  if (!hsApi || typeof hsApi.openConsole !== "function") {
    throw new Error("Documented Hammerspoon 2 hs.openConsole() API is unavailable");
  }
  const rows = appRows(apps.secondary, 6, undefined, api);
  // The bottom row comes from config/user.js (`launchers.extraRow`): apps by name,
  // or the built-in Console card.
  const cards = require("../modules/grid-cards.js");
  const extraKinds = {
    app: card => api.Action.new(Object.assign({ key: card.key, application: card.app },
      card.name ? { description: card.name } : {}, card.icon ? { icon: cards.iconFor(api, card.icon) } : {})),
    builtin: card => {
      if (card.builtin !== "console") throw new TypeError(`Xtra Apps grid: unknown built-in '${card.builtin}' (known: console)`);
      return api.Action.new({ key: card.key, description: card.name, icon: cards.iconFor(api, card.icon), handler: () => hsApi.openConsole() });
    },
  };
  const extraRow = require("../config/index.js").launchers.extraRow.map(card => {
    const kind = cards.kindOf(card, Object.keys(extraKinds), "Xtra Apps grid");
    return kind ? extraKinds[kind](card) : api.Action.new({ key: card.key, empty: true });
  });
  if (extraRow.length) rows.push(extraRow);
  const config = tallGridConfig(configModule, api, gridConfig);
  configModule.keybindings.registerGrid('hyper', 'x', 'Extra Apps', 'Secondary app launcher grid');
  return api.Grid.new(configModule.hotkeys.hyper, "x", rows, "Xtra Apps Grid", config);
}
// What the Help grid shows besides the Hyper+key app launchers, which come from
// config/user.js. `chords` are the registered hotkeys a card stands for, in the
// form scripts/smoke-hotkeys.json uses; tests check that together they cover it.
const HYPER = "cmd+ctrl+alt+shift", SUPER = "cmd+ctrl+alt";
// Hyper+key cards that are not app launchers: [key, description, badge kind, ...SF Symbols].
const HELP_HYPER = [
  ["0", "System Toggles", "system", "switch.2", "slider.horizontal.3"],
  ["8", "Window Layouts", "window", "rectangle.3.group.fill", "macwindow.on.rectangle", "macwindow"],
  ["9", "Music Controls", "media", "music.note"],
  ["`", "Clear Notifications", "alert", "bell.slash.fill", "bell.slash"],
  ["'", "Thaw menu-bar items", "system", "snowflake"],
  ["\\", "Folders", "files", "folder.fill", "folder"],
  ["a", "Actions Grid", "action", "bolt.fill"],
  ["j", "Jump To Sites", "web", "safari.fill", "safari", "globe"],
  ["n", "Notes Grid", "notes", "note.text", "note"],
  ["q", "Audio", "media", "speaker.wave.3.fill", "speaker.wave.2.fill"],
  ["r", "Window Resize", "window", "arrow.up.left.and.arrow.down.right"],
  ["x", "Xtra Apps", "apps", "square.grid.3x3.fill", "square.grid.2x2.fill"],
];
const ARROWS = ["up", "down", "left", "right"];
// Cards with no key of their own (other modifier layers can't share this modal),
// one row each: [description, chords, badge kind, ...SF Symbols].
const HELP_OTHER = [
  [
    ["Hyper+Arrows Snap window", ARROWS.map(k => `${HYPER}+${k}`), "window", "arrow.up.and.down.and.arrow.left.and.right", "arrow.left.and.right"],
    ["Super+A App actions", [`${SUPER}+a`], "super", "wand.and.stars", "sparkles"],
    ["Super+/ Espanso", [`${SUPER}+/`], "super", "text.magnifyingglass", "magnifyingglass"],
    ["Super+V Clipboard", [`${SUPER}+v`], "super", "doc.on.clipboard.fill", "doc.on.clipboard"],
    ["Super+B Battery levels", [`${SUPER}+b`], "super", "battery.100percent.bolt", "battery.100"],
    ["Super+T Browser tabs", [`${SUPER}+t`], "super", "magnifyingglass.circle.fill", "magnifyingglass"],
    ["Super+K Show keys", [`${SUPER}+k`], "super", "keyboard.badge.eye", "keyboard"],
    ["Cmd+Ctrl+\u2190/\u2192 Window to next screen", ["cmd+ctrl+left", "cmd+ctrl+right"], "window", "rectangle.portrait.and.arrow.right", "arrow.right.square"],
  ],
  [
    ["Alt+M Markdown", ["alt+m"], "alt", "text.badge.checkmark", "doc.richtext"],
    ["Alt+S Menu shortcuts", ["alt+s"], "alt", "filemenu.and.selection", "list.bullet.rectangle"],
    ["Alt+V Type the clipboard", ["alt+v"], "alt", "keyboard.fill", "keyboard"],
    ["F18 Grid Tile", ["f18"], "window", "square.grid.3x3.square", "square.grid.3x3"],
    // The Contexts app owns Hyper+Space, so it registers nothing here.
    ["Space Contexts app", [], "hyper", "rectangle.stack.fill", "square.stack.3d.up.fill"],
    ["Tap Hyper (Caps Lock)", ["f19"], "hyper", "capslock.fill", "capslock"],
  ],
];
// At most this many cards a row; the Hyper cards are spread evenly over their rows.
const HELP_MAX_COLUMNS = 8;
// Sort order for Hyper cards: digits and punctuation first, then letters.
const keyRank = key => (/^[a-z]$/.test(key) ? "1" : "0") + key;
/** Every hotkey the Help grid describes, as in scripts/smoke-hotkeys.json. */
function helpChords() {
  return [
    ...HELP_HYPER.map(([key]) => `${HYPER}+${key}`),
    ...apps.primary.map(app => `${HYPER}+${app.key}`),
    ...HELP_OTHER.flat().flatMap(([, chords]) => chords),
  ];
}
function createHelpCheatsheet(gridCraft, gridConfig, injectedHs) {
  const api = gridAPI(gridCraft), configModule = require("../modules/grid-config");
  const hsApi = injectedHs || (typeof hs !== "undefined" ? hs : null);
  const { renderBadge } = require("../modules/help-icons.js");
  const cards = require("../modules/grid-cards.js");
  // A coloured badge with an SF Symbol; left off (the default icon shows) if it cannot be drawn.
  const badge = (kind, ...symbols) => {
    try { return api.Icon.fromImage(renderBadge({ hs: hsApi, HSImage: globalThis.HSImage, kind, symbols })) || undefined; } catch (error) { return undefined; }
  };
  // An app's own icon by bundle ID, or undefined if it cannot be loaded.
  const appIcon = bundleId => { try { return api.Icon.forApplication(bundleId, true) || undefined; } catch (error) { return undefined; } };
  const icons = { "'": () => appIcon("com.stonerl.Thaw") };
  // Hyper cards: the fixed ones above plus every launcher in config/user.js.
  const hyperCards = [
    ...HELP_HYPER.map(([key, description, kind, ...symbols]) => ({ key, make: () =>
      infoAction(api, key, description, hsApi, (icons[key] && icons[key]()) || badge(kind, ...symbols)) })),
    ...apps.primary.map(app => ({ key: app.key, make: () => api.Action.new({ key: app.key, description: app.name,
      application: app.app || app.id, applicationIsBundleID: !app.app && typeof app.id === "string" }) })),
  ].sort((a, b) => keyRank(a.key).localeCompare(keyRank(b.key)));
  const rows = [
    ...cards.chunkRows(hyperCards.map(card => card.make()),
      Math.ceil(hyperCards.length / Math.ceil(hyperCards.length / HELP_MAX_COLUMNS))),
    ...HELP_OTHER.map(row => row.map(([description, , kind, ...symbols]) => api.Action.new({ description, icon: badge(kind, ...symbols) }))),
  ];
  const config = tallGridConfig(configModule, api, gridConfig);
  config.iconSize = 52; // leaves room for a two-line label under each icon
  // No trigger chord: a lone Hyper tap opens this grid (modules/hyper-tap-help.js).
  // v1's Hyper+Q was removed at the user's request on November 16, 2026.
  return api.Grid.new(null, null, rows, "Keyboard Shortcuts", config);
}
// What each chord does, for the key display (modules/key-display.js): the Help grid's
// own labels, keyed like helpChords(), without the chord name the card starts with.
function helpLabels() {
  const labels = new Map();
  for (const [key, description] of HELP_HYPER) labels.set(`${HYPER}+${key}`, description);
  for (const app of apps.primary) labels.set(`${HYPER}+${app.key}`, app.name);
  for (const [description, chords] of HELP_OTHER.flat()) {
    const what = description.replace(/^(\S*\+\S*|F\d+)\s+/, "");
    for (const chord of chords) labels.set(chord, what);
  }
  labels.set("f19", "Help");
  return labels;
}

module.exports = { createExtraApps, createHelpCheatsheet, helpChords, helpLabels };
