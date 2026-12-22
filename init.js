// Personal Hammerspoon 2 configuration.
//
// Loading order: Spoons, then grids and hotkeys, then URL handlers, then watchers,
// then the startup logo. Every feature starts inside its own guard, so one failure
// is logged ("… remains inactive: <reason>") and never stops the rest of the config.
// Each feature's controller or grid is kept on globalThis, so `hs2` and
// `npm run smoke` can see what actually started.

console.log("Hammerspoon 2 personal config loading");
// Record this load for `npm run smoke`: warnings and errors logged while loading,
// and whether init.js reached its last line. See modules/load-report.js.
const configLoadReport = require("./modules/load-report.js").begin();

// Hammerspoon 2 does not start CLI IPC automatically; `hs2` needs it.
if (hs.ipc && typeof hs.ipc.start === "function") {
  hs.ipc.start();
  console.log("Hammerspoon 2 IPC startup requested");
} else {
  console.warn("Hammerspoon 2 hs.ipc.start() is unavailable; CLI IPC is disabled");
}

// ── Helpers ─────────────────────────────────────────────────────────────────────

const normalizeMods = mods =>
  Array.isArray(mods) ? mods.map(String).map(mod => mod.toLowerCase()).sort().join("+") : "";

// Throws unless the chord is free: no Hammerspoon 2 hotkey owns it already, and
// macOS reports it assignable (a system shortcut can veto it).
function assertChordFree(mods, key, chord) {
  const wanted = normalizeMods(mods);
  const taken = hs.hotkey.getHotkeys().some(item =>
    String(item.key).toLowerCase() === key.toLowerCase() && normalizeMods(item.mods) === wanted);
  if (taken) throw new Error(`${chord} is already registered in Hammerspoon 2`);
  if (!hs.hotkey.assignable(mods, key)) throw new Error(`${chord} is unavailable at the macOS level`);
}

// Builds a grid whose root trigger is `chord`, after checking the chord is free.
// Returns the grid, or null if the chord is taken or the build fails.
function startGrid(name, chord, mods, key, build) {
  try {
    assertChordFree(mods, key, chord);
    const grid = build();
    console.log(`Hammerspoon 2 ${name} active (${chord})`);
    return grid;
  } catch (error) {
    console.warn(`Hammerspoon 2 ${name} remains inactive: ${String(error)}`);
    return null;
  }
}

// Same as startGrid for a grid whose build is asynchronous. `onReady` receives the
// grid once it exists.
function startGridAsync(name, chord, mods, key, build, onReady) {
  try {
    assertChordFree(mods, key, chord);
    build()
      .then(grid => {
        onReady(grid);
        console.log(`Hammerspoon 2 ${name} active (${chord})`);
      })
      .catch(error => console.warn(`Hammerspoon 2 ${name} remains inactive: ${String(error)}`));
  } catch (error) {
    console.warn(`Hammerspoon 2 ${name} remains inactive: ${String(error)}`);
  }
}

// Creates a controller and calls its start(). Returns it, or null on failure.
// The controller does its own chord checks in start(). `detail` may be a function
// of the started controller.
function startController(name, detail, create) {
  try {
    const controller = create();
    controller.start();
    console.log(`Hammerspoon 2 ${name} active (${typeof detail === "function" ? detail(controller) : detail})`);
    return controller;
  } catch (error) {
    console.warn(`Hammerspoon 2 ${name} remains inactive: ${String(error)}`);
    return null;
  }
}

// ── Spoons and grid engine ──────────────────────────────────────────────────────

// hs.spoons.load() takes the literal directory name: always include `.spoon2`.
// It never appends the suffix, and a wrong name here kills the whole config.
const GridCraft = hs.spoons.load("GridCraft.spoon2");
globalThis.GridCraft = GridCraft;
globalThis.gridConfig = require("./modules/grid-config.js");
globalThis.defaultGridConfig = globalThis.gridConfig.createGridConfig(GridCraft);
globalThis.gridConfig.init();
const HYPER = globalThis.gridConfig.hotkeys.hyper;
const SUPER = globalThis.gridConfig.hotkeys.super;

// Every Spoon is a self-contained .spoon2 bundle. Loading one binds nothing; each is
// started further down. A Spoon that fails to load is null, and features that need
// it log why they stayed off.
const spoonPackages = {
  ModalMgr: "ModalMgr.spoon2",
  WiFiTransitions: "WiFiTransitions.spoon2",
  FadeLogo: "FadeLogo.spoon2",
  GridTile: "GridTile.spoon2",
  WinWin: "WinWin.spoon2",
  Layouts: "Layouts.spoon2",
  KSheet: "KSheet.spoon2",
  MiroWindowsManager: "MiroWindowsManager.spoon2",
  WindowScreenLeftAndRight: "WindowScreenLeftAndRight.spoon2",
  Coffee: "Coffee.spoon2",
  Clipboard: "Clipboard.spoon2",
};
globalThis.loadedSpoons = Object.create(null);
for (const [name, packageDir] of Object.entries(spoonPackages)) {
  try {
    globalThis.loadedSpoons[name] = hs.spoons.load(packageDir);
  } catch (error) {
    globalThis.loadedSpoons[name] = null;
    console.warn(`Hs2 Spoon package ${packageDir} unavailable: ${String(error)}`);
  }
}
function requireSpoon(name) {
  const spoon = globalThis.loadedSpoons[name];
  if (!spoon) throw new Error(`Hs2 Spoon package for ${name} is unavailable`);
  return spoon;
}

// Grid factories by name (modules/grids.js). Resize and Layouts come from the loaded
// Spoons instead, so a Spoon that failed to load says so when its grid is built.
globalThis.gridFactories = Object.freeze({
  ...require("./modules/grids.js"),
  resize: (...args) => requireSpoon("WinWin").createGrid(...args),
  layouts: (...args) => requireSpoon("Layouts").createGrid(...args),
});

// Factories kept on globalThis so features can be rebuilt from `hs2`.
globalThis.createAppLaunchers = () => require("./modules/app-launchers.js").createAppLaunchers({ hs });
globalThis.createSuperHotkeys = (keys) => requireSpoon("ModalMgr").createController({
  hs, gridConfig: globalThis.gridConfig, GridCraft, keys,
  // ModalMgr owns no app knowledge; the actions are injected, and loaded only on the
  // first key press.
  handlers: () => require("./modules/super-actions.js"),
});
globalThis.createWindowManagement = (HSRect, keys) =>
  requireSpoon("MiroWindowsManager").createController({ hs, HSRect, keys });
globalThis.createWindowScreenTransfer = (HSRect, keys) =>
  requireSpoon("WindowScreenLeftAndRight").createController({ hs, HSRect, keys });
globalThis.createCoffee = (options) => require("./modules/coffee.js").createCoffee(hs, options);
globalThis.createAutoReload = () => require("./modules/auto-reload.js").createAutoReload(hs);
globalThis.createGridTile = (HSRect) => requireSpoon("GridTile").createController({ hs, HSRect });
globalThis.createWifiTransitionWatcher = (onTransition) =>
  requireSpoon("WiFiTransitions").createController(onTransition);
globalThis.createTailscaleDNSWatcher = () => require("./modules/system.js").createTailscaleDNSWatcher();

// Music players: Sonos at home, Squeezebox at work, Apple Music or Pandora elsewhere. Set up before
// the grids, because Hyper+9 and the Actions grid's Music card both use them. Building
// providers plays nothing.
globalThis.musicProviders = require("./modules/music-providers.js").createMusicProviders({
  hs, squeezeboxScript: require("./config/index.js").paths.squeezebox });
globalThis.musicURLModule = require("./modules/music-url.js");
globalThis.musicURLModule.configureMusic(globalThis.musicProviders);

// ── Keyboard: shortcut sheet and app launchers ──────────────────────────────────

// Alt+S shows the frontmost app's menu shortcuts.
globalThis.hotkeyCheatsheet = startController("KSheet", "Alt+S", () =>
  requireSpoon("KSheet").createController({ hs }));

// Alt+M formats the selected text as Markdown (grids/markdown.js).
globalThis.markdownMode = startController("Markdown mode", "Alt+M", () => {
  assertChordFree(["alt"], "m", "Alt+M");
  return globalThis.gridFactories.markdown({ GridCraft, gridConfig: globalThis.gridConfig, hs });
});

// Super+V: clipboard history as a grid, a key per entry (Spoons/Clipboard.spoon2).
// config/user.js `clipboardHistory` sets where it is kept and how many entries.
globalThis.clipboardHistory = startController("clipboard history", "Super+V", () => {
  const settings = require("./config/index.js").clipboardHistory;
  if (!settings || settings.enabled !== true) throw new Error("clipboardHistory.enabled is not true in config/user.js");
  return requireSpoon("Clipboard").createController({
    hs, GridCraft, gridConfig: globalThis.gridConfig, mods: SUPER, key: "v", chord: "Super+V",
    dir: settings.dir, size: settings.size, pasteOnSelect: settings.pasteOnSelect, checkChord: assertChordFree,
    ...(settings.typeKey && { typeMods: settings.typeMods, typeKey: settings.typeKey, typeChord: settings.typeChord }),
  });
});

// Super+B: battery levels of this Mac and the Bluetooth devices around it, and the
// low-battery notifications (modules/bluetooth-battery.js). They share one monitor, which
// remembers the last level of each device in config/user.js `bluetoothBattery.dir`.
globalThis.bluetoothBatteryMonitor = null;
globalThis.bluetoothBattery = null;
globalThis.bluetoothBatteryAlerts = null;
try {
  const bluetoothBatteryModule = require("./modules/bluetooth-battery.js");
  const settings = require("./config/index.js").bluetoothBattery || {};
  // icons: [[device name, kind], ...] picks a device's glyph where its name doesn't say what it is.
  globalThis.bluetoothBatteryMonitor = bluetoothBatteryModule.createBatteryMonitor({
    hs, dir: settings.dir, kinds: Object.fromEntries(settings.icons || []),
  });
  globalThis.bluetoothBattery = startController("Bluetooth battery", "Super+B", () =>
    bluetoothBatteryModule.createBluetoothBattery({
      hs, GridCraft, gridConfig: globalThis.gridConfig, mods: SUPER, key: "b", chord: "Super+B", checkChord: assertChordFree,
      monitor: globalThis.bluetoothBatteryMonitor, lowPercent: settings.lowPercent,
    }));
  // Low-battery notifications for live devices. `lowPercent` sets the threshold (0
  // turns them off), `checkMinutes` how often to check.
  globalThis.bluetoothBatteryAlerts = startController("Bluetooth low-battery alerts",
    alerts => `at ${alerts.getState().lowPercent}%`, () =>
      bluetoothBatteryModule.createLowBatteryAlerts({
        hs, lowPercent: settings.lowPercent, checkMinutes: settings.checkMinutes,
        monitor: globalThis.bluetoothBatteryMonitor,
      }));
} catch (error) {
  console.warn(`Hammerspoon 2 Bluetooth battery remains inactive: ${String(error)}`);
}

// Super+T: search every open Chrome and Safari tab and switch to one
// (modules/browser-tabs.js). config/user.js `browserTabs.browsers` lists the browsers.
globalThis.browserTabs = startController("browser tabs", "Super+T", () =>
  require("./modules/browser-tabs.js").createBrowserTabs({
    hs, mods: SUPER, key: "t", chord: "Super+T", checkChord: assertChordFree,
    browsers: (require("./config/index.js").browserTabs || {}).browsers,
  }));

// Super+K: show the keys you press at the bottom left of the screen, for recordings
// (modules/key-display.js). The Actions grid's `keyDisplay` card toggles it too.
globalThis.keyDisplay = startController("key display", "Super+K", () =>
  require("./modules/key-display.js").createKeyDisplay({
    hs, mods: SUPER, key: "k", chord: "Super+K", checkChord: assertChordFree,
    labels: require("./grids/apps-launchers.js").helpLabels(),
  }));

// Hyper+`: dismiss every notification on screen, through Notification Center's
// Accessibility tree (modules/notifications.js).
globalThis.notificationClearer = startController("clear notifications", "Hyper+`", () =>
  require("./modules/notifications.js").createNotificationClearer({
    hs, mods: HYPER, key: "`", chord: "Hyper+`", checkChord: assertChordFree,
  }));

// Hyper+letter opens an app (modules/apps.js).
globalThis.appLauncherController = startController("app launchers",
  launchers => `${launchers.getState().count} shortcuts`, () => globalThis.createAppLaunchers());

// ── Grids ───────────────────────────────────────────────────────────────────────
// Building a grid binds its root chord only. No child action runs until it is picked.

globalThis.extraAppsGrid = startGrid("Xtra Apps grid", "Hyper+X", HYPER, "x", () =>
  globalThis.gridFactories.extraApps(GridCraft, globalThis.defaultGridConfig, hs));

// Actions grid. Its Caffeinate cards drive Coffee.spoon2: the Spoon owns sleep
// prevention, the menubar item and the saved session; the adapter adds timed expiry
// for the 15/30/60/120/300-minute choices. Coffee starts here, with the grid, so its
// saved session is restored at load.
globalThis.actionsGrid = null;
globalThis.caffeinateSpoon = null;
globalThis.caffeinateSpoonController = null;
startGridAsync("Actions Grid", "Hyper+A", HYPER, "a", () => {
  try {
    const coffeeSpoon = requireSpoon("Coffee");
    if (typeof coffeeSpoon.start !== "function" || typeof coffeeSpoon.setState !== "function") {
      throw new TypeError("Coffee.spoon2 must expose start() and setState()");
    }
    coffeeSpoon.durations = [15, 30, 60, 120, 300];
    // Caffeinate sessions keep the display awake too, not just the system.
    const controller = coffeeSpoon.createCaffeinateAdapter(coffeeSpoon, hs, { keepDisplayAwake: true });
    coffeeSpoon.start();
    globalThis.caffeinateSpoon = coffeeSpoon;
    globalThis.caffeinateSpoonController = controller;
  } catch (error) {
    console.warn(`Coffee Spoon integration remains inactive: ${String(error)}`);
  }
  return globalThis.gridFactories.actions({ GridCraft, gridConfig: globalThis.gridConfig,
    coffee: globalThis.caffeinateSpoonController, musicApp: globalThis.musicURLModule.liveMusicApp() });
}, grid => { globalThis.actionsGrid = grid; });

globalThis.systemTogglesGrid = startGrid("System Toggles grid", "Hyper+0", HYPER, "0", () =>
  globalThis.gridFactories.toggle({ GridCraft, gridConfig: globalThis.gridConfig, hs }));

// Reads the saved layouts (~/.hammerspoon2/layouts.json) when built.
globalThis.layoutsGrid = startGrid("Window Layouts grid", "Hyper+8", HYPER, "8", () =>
  globalThis.gridFactories.layouts({ GridCraft, gridConfig: globalThis.gridConfig, hs, HSRect: globalThis.HSRect }));

// Super+A app actions and Super+/ Espanso search.
globalThis.superActionsController = startController("Super actions", "Super+A, Super+/ → Espanso cmd search", () =>
  globalThis.createSuperHotkeys(["a", "/"]));

// ── Windows ─────────────────────────────────────────────────────────────────────

// Hyper+arrows snap the focused window. Hyper+F stays with Finder.
globalThis.windowManagementController = startController("window arrows", "Hyper+arrows", () =>
  globalThis.createWindowManagement(globalThis.HSRect, ["up", "down", "left", "right"]));

// Cmd+Ctrl+Left/Right moves the focused window to the display on that side, keeping
// its proportional position.
globalThis.windowScreenTransferController = startController("display transfer", "Cmd+Ctrl+Left/Right", () =>
  globalThis.createWindowScreenTransfer(globalThis.HSRect, ["screen-left", "screen-right"]));

// ── URL handlers (hammerspoon2://<event>) ───────────────────────────────────────
// Event names are case-sensitive. Each registers a handler only; nothing runs until
// a URL arrives.

// Music: the providers were set up above, before the grids.
globalThis.musicURLModule.bindProviderURLs();   // the location's provider event + pandora
globalThis.musicURLModule.bindMusicURL();       // music?action=…  (Stream Deck, BTT, KM)
try {
  require("./modules/jumpto.js").bindURL();     // jumpto?target=… (Talon)
} catch (error) {
  console.warn(`Hammerspoon 2 jumpto URL handler remains inactive: ${String(error)}`);
}
try {
  // layouts?layout=… (Stream Deck)
  if (globalThis.layoutsGrid) requireSpoon("Layouts").bindURL(hs, globalThis.layoutsGrid);
} catch (error) {
  console.warn(`Hammerspoon 2 layouts URL handler remains inactive: ${String(error)}`);
}

// Clicked links: Google in Chrome, everything else in Safari (config/user.js
// `browsers`). Takes effect only while Hammerspoon 2 is the default browser.
globalThis.browserRouter = startController("browser router",
  router => (router.getState().isDefault ? "default browser" : "not the default browser yet"),
  () => require("./modules/browser-router.js").createBrowserRouter({ hs }));

// ── More grids ──────────────────────────────────────────────────────────────────

globalThis.createMusicGrid = () => globalThis.gridFactories.music({
  GridCraft,
  gridConfig: globalThis.gridConfig,
  // Picks the player for the current location on each press.
  musicApp: globalThis.musicURLModule.liveMusicApp(),
});
globalThis.musicGrid = startGrid("Music Controls grid", "Hyper+9", HYPER, "9", () =>
  globalThis.createMusicGrid());

// Help has no chord of its own: a lone tap on Hyper (Caps Lock) opens it. Karabiner
// sends F19 for that tap; see modules/hyper-tap-help.js.
globalThis.helpCheatsheet = null;
try {
  globalThis.helpCheatsheet = globalThis.gridFactories.helpCheatsheet(GridCraft, globalThis.defaultGridConfig, hs);
} catch (error) {
  console.warn(`Hammerspoon 2 Help Cheatsheet remains inactive: ${String(error)}`);
}
globalThis.hyperTapHelp = null;
try {
  if (!globalThis.helpCheatsheet) throw new Error("the Help grid is not active");
  globalThis.hyperTapHelp = require("./modules/hyper-tap-help.js")
    .createHyperTapHelp({ hs, grid: globalThis.helpCheatsheet })
    .start();
  console.log("Hammerspoon 2 Hyper tap opens Help (F19)");
} catch (error) {
  globalThis.hyperTapHelp = null;
  console.warn(`Hammerspoon 2 Hyper tap help remains inactive: ${String(error)}`);
}

globalThis.jumpGrid = startGrid("Jump To Sites grid", "Hyper+J", HYPER, "j", () =>
  globalThis.gridFactories.jump({ GridCraft, gridConfig: globalThis.gridConfig }));

globalThis.notesGrid = startGrid("Notes Grid", "Hyper+N", HYPER, "n", () =>
  globalThis.gridFactories.notes({ GridCraft, gridConfig: globalThis.gridConfig, hs }));

// Window Resize. Its `g` card is Miro's centred-square cycle, borrowed from a Miro
// controller built with no keys, so it binds nothing (Hyper+F stays with Finder).
globalThis.resizeGrid = startGrid("Window Resize grid", "Hyper+R", HYPER, "r", () => {
  const centredSquareSnap = requireSpoon("MiroWindowsManager").createController({ hs, HSRect: globalThis.HSRect, keys: [] });
  return globalThis.gridFactories.resize({ GridCraft, gridConfig: globalThis.gridConfig, hs, HSRect: globalThis.HSRect,
    centredSquare: win => centredSquareSnap.cycleCenteredSize(win) });
});

// Speaker and mic volume (hold to repeat), mute and default device.
globalThis.audioGrid = startGrid("Audio grid", "Hyper+Q", HYPER, "q", () =>
  globalThis.gridFactories.audio({ GridCraft, gridConfig: globalThis.gridConfig, hs }));

// Thaw menu-bar items at Hyper+'. Its start() does its own chord checks.
globalThis.thawGrid = startController("Thaw menu-bar grid", "Hyper+'", () =>
  globalThis.gridFactories.thawItems({ GridCraft, gridConfig: globalThis.gridConfig, hs }));

// Folders, from a read-only zoxide query at build time.
globalThis.foldersGrid = null;
startGridAsync("Folders grid", "Hyper+backslash", HYPER, "\\", () =>
  globalThis.gridFactories.folders({ GridCraft, gridConfig: globalThis.gridConfig, hs }),
grid => { globalThis.foldersGrid = grid; });

// GridTile opens on F18 (double-tap F3).
globalThis.gridTileController = startController("GridTile", "F18; double-tap F3", () =>
  globalThis.createGridTile(globalThis.HSRect));

// ── Watchers ────────────────────────────────────────────────────────────────────

// Firewall: every Wi-Fi change (including losing Wi-Fi), and one pass at load,
// reconciles the application firewall. Away from home/work it is turned on through
// the macOS admin prompt; back at home/work it is turned off only if Hammerspoon
// turned it on.
globalThis.firewallReconcile = () => require("./modules/system.js").reconcileFirewall()
  .catch(error => console.error(`[Firewall] reconciliation failed: ${String(error)}`));
globalThis.wifiTransitionWatcher = null;
try {
  globalThis.wifiTransitionWatcher = globalThis.createWifiTransitionWatcher(
    () => globalThis.firewallReconcile());
  globalThis.wifiTransitionWatcher.start();
  globalThis.firewallReconcile();
  console.log("Hammerspoon 2 Wi-Fi firewall watcher active");
} catch (error) {
  globalThis.wifiTransitionWatcher = null;
  console.warn(`Hammerspoon 2 Wi-Fi firewall watcher remains inactive: ${String(error)}`);
}

// Tailscale DNS follows the Fortinet VPN: connecting runs
// `tailscale set --accept-dns=false`, disconnecting `--accept-dns=true`, plus one
// silent sync 2 s after start.
globalThis.tailscaleDNSWatcher = null;
try {
  const watcher = globalThis.createTailscaleDNSWatcher();
  if (!watcher.start()) throw new Error("watcher did not start");
  globalThis.tailscaleDNSWatcher = watcher;
  console.log("Hammerspoon 2 Tailscale DNS watcher active (Fortinet VPN)");
} catch (error) {
  console.warn(`Hammerspoon 2 Tailscale DNS watcher remains inactive: ${String(error)}`);
}

console.log("Hammerspoon 2 config loaded");

// ── Startup logo and reload notice ──────────────────────────────────────────────

// Last on purpose: it is cosmetic, so a failure here must never cost a hotkey.
// `globalThis.startupLogo` records the outcome: the animation is over in ~1.5 s,
// before `hs2` can connect, so this is the only way to tell afterwards that it ran.
globalThis.startupLogo = { shown: false, at: null, error: null };
try {
  const fadeLogo = requireSpoon("FadeLogo");
  fadeLogo.configure({ runTime: 1.0 });
  fadeLogo.start();
  globalThis.startupLogo = { shown: true, at: new Date().toISOString(), error: null };
} catch (error) {
  globalThis.startupLogo = { shown: false, at: new Date().toISOString(), error: String(error) };
  console.warn(`Hammerspoon 2 startup logo did not show: ${String(error)}`);
}

// Request notification permission (macOS prompts only once) and confirm the reload.
require("./modules/reload-notification.js").notifyConfigReloaded(hs);

// Last line: marks the load as finished for `npm run smoke`.
configLoadReport.finish();
