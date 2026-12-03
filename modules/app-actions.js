'use strict';

// Staged v2 port of the v1 Super+A app registry. Importing this module is inert:
// it neither reads frontmost-app state nor creates a chooser or binds a hotkey.
// Call create({hs, usageTracker, adapters, gridConfig, GridCraft}) and then invoke show().

const registry = {
  Safari: [
    ['c', 'Open in Chrome', 'adapter:safariOpenInChrome'],
    // `toolbar` cards click the browser extension button with that name, as you would
    // (modules/toolbar-button.js).
    ['i', 'Save to Instapaper', 'toolbar', 'Instapaper'],
    ['p', 'Bookmark to Pinboard', 'toolbar', 'Add to Pinboard'],
    ['d', 'Bookmark to DEVONthink', 'toolbar', 'Clip to DEVONthink'],
    ['o', 'Clip to Obsidian', 'toolbar', 'Obsidian Web Clipper'],
    // Cmd+Shift+R toggles Reader; Safari greys it out on pages without an article.
    ['r', 'Reader View', 'key', ['cmd', 'shift'], 'r'],
    // No shortcut exists, so this clicks the menu item; Safari asks where to save.
    ['s', 'Save to PDF', 'menu', ['File', 'Export as PDF…']],
    ['t', 'Add to Things', 'adapter:safariAddToThings'],
  ],
  'Google Chrome': [
    ['d', 'Toggle DevTools', 'key', ['alt', 'cmd'], 'i'],
    ['r', 'Reload Page', 'key', ['cmd'], 'r'],
    ['h', 'Hard Reload', 'key', ['cmd', 'shift'], 'r'],
    ['s', 'Open in Safari', 'adapter:chromeOpenInSafari'],
    ['b', 'Bookmark Page', 'key', ['cmd'], 'd'],
    ['i', 'Incognito Window', 'key', ['cmd', 'shift'], 'n'],
    ['u', 'Copy URL', 'adapter:chromeCopyURL'],
    ['o', 'Clip to Obsidian', 'toolbar', 'Obsidian Web Clipper'],
  ],
  Obsidian: [
    ['n', 'New Note', 'key', ['cmd'], 'n'],
    ['s', 'Search/Quick Switcher', 'key', ['cmd'], 'o'],
    ['d', 'Daily Note', 'key', ['cmd', 'shift'], 'd'],
    ['g', 'Graph View', 'key', ['cmd', 'shift'], 'g'],
    ['p', 'Command Palette', 'key', ['cmd', 'shift'], 'p'],
    ['e', 'Toggle Preview', 'key', ['cmd'], 'e'],
  ],
  Things: [
    ['q', 'Quick Entry', 'key', ['shift'], 'f1'],
    ['n', 'New To-Do', 'key', ['cmd'], 'n'],
    ['s', 'Search', 'key', ['cmd'], 'f'],
    ['t', 'Today', 'key', ['cmd'], '1'],
    ['i', 'Inbox', 'key', ['cmd'], '2'],
    ['l', 'Logbook', 'key', ['cmd'], 'l'],
  ],
  MailMate: [
    ['d', 'Send to DEVONthink', 'key', ['ctrl', 'alt'], 'd'],
    ['t', 'Send to Things', 'key', ['ctrl', 'alt'], 't'],
    ['r', 'Send to Receipts', 'key', ['ctrl', 'alt'], 'r'],
    ['a', 'AS Unread', 'adapter:mailmateAsUnread'],
    ['n', 'DN Unread', 'adapter:mailmateDnUnread'],
    ['g', 'Gmail-hhg Unread', 'adapter:mailmateGmailHhgUnread'],
    ['1', 'DN Newsletter', 'adapter:mailmateDnNewsletter'],
    ['2', 'List Newsletter', 'adapter:mailmateListNewsletter'],
    ['3', 'NL Unread', 'adapter:mailmateNlUnread'],
    ['s', 'Select Screen', 'adapter:mailmateSelectScreen'],
    ['x', 'Delete Screen', 'adapter:mailmateDeleteScreen'],
    ['m', 'Mark All as Read', 'sequence:mailmateMarkAllAsRead'],
  ],
  // Spark has no scripting; see modules/spark-mail.js for how the email is captured.
  'Spark Mail': [
    ['d', 'Send to DEVONthink', 'adapter:sparkDevonthink'],
    ['t', 'Send to Things', 'adapter:sparkThings'],
    ['r', 'Send to Receipts', 'adapter:sparkReceipts'],
  ],
  // v1 delegates Finder to folder_actions.create(), not a verified fixed action list.
  Finder: null,
};

// Per-action icons, by bundle ID, for actions that hand off to another app. Actions
// without an entry show the frontmost app's own icon.
const actionIcons = {
  Safari: {
    c: 'com.google.Chrome',
    d: 'com.devon-technologies.think',
    i: 'com.marcoarment.instapaperpro',
    o: 'md.obsidian',
    // Pinboard has no app of its own; this is the "bookmarker for pinboard" app.
    p: 'kristofa.pinboard.in-bookmarker',
    s: 'com.readdle.PDFExpert-Mac',
    t: 'com.culturedcode.ThingsMac',
  },
  'Google Chrome': {
    o: 'md.obsidian',
    s: 'com.apple.Safari',
  },
  MailMate: {
    d: 'com.devon-technologies.think',
    t: 'com.culturedcode.ThingsMac',
    r: 'de.holtwick.mac.receipts-setapp',
  },
  'Spark Mail': {
    d: 'com.devon-technologies.think',
    t: 'com.culturedcode.ThingsMac',
    r: 'de.holtwick.mac.receipts-setapp',
  },
};

const sparkActions = {
  sparkDevonthink: 'toDevonthink',
  sparkThings: 'toThings',
  sparkReceipts: 'toReceipts',
};

// MailMate cards run these Keyboard Maestro macros, set in config/user.js under
// keyboardMaestro.mailmate.
const mailmateMacros = {
  mailmateAsUnread: 'asUnread',
  mailmateDnUnread: 'dnUnread',
  mailmateGmailHhgUnread: 'gmailUnread',
  mailmateDnNewsletter: 'dnNewsletter',
  mailmateListNewsletter: 'listNewsletter',
  mailmateNlUnread: 'nlUnread',
  mailmateSelectScreen: 'selectScreen',
  mailmateDeleteScreen: 'deleteScreen',
};

// A single currently-open app grid; Super+A opens it directly without another root key.
let currentGrid = null;

function create(options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('create expects an options object');
  }
  const { hs, usageTracker, adapters = {}, gridConfig = globalThis.gridConfig, GridCraft = globalThis.GridCraft } = options;
  if (!adapters || typeof adapters !== 'object' || Array.isArray(adapters)) {
    throw new TypeError('adapters must be an object of functions');
  }
  if (!hs || !hs.application || typeof hs.application.frontmost !== 'function' ||
      !hs.eventtap || typeof hs.eventtap.keyStroke !== 'function' || !hs.timer ||
      typeof hs.timer.doAfter !== 'function') {
    throw new TypeError('create requires documented hs.application, hs.eventtap, and hs.timer APIs');
  }
  if (!GridCraft || !GridCraft.Grid || typeof GridCraft.Grid.new !== 'function' ||
      !GridCraft.Action || typeof GridCraft.Action.new !== 'function' ||
      !GridCraft.Icon || typeof GridCraft.Icon.phosphor !== 'function') {
    throw new TypeError('create requires GridCraft Grid, Action, and Icon APIs');
  }
  if (!gridConfig || !Array.isArray(gridConfig.hotkeys && gridConfig.hotkeys.super) ||
      typeof gridConfig.createGridConfig !== 'function') {
    throw new TypeError('create requires GridCraft hotkeys and createGridConfig');
  }

  function show() {
    const app = hs.application.frontmost();
    // The installed Hs2 runtime exposes the localized app name as `.name` while
    // its documented `.title` currently reads undefined for NSRunningApplication.
    const appName = app && (app.title || app.name);
    if (!appName) return unavailable('Could not detect the frontmost application');
    if (!Object.prototype.hasOwnProperty.call(registry, appName)) return unavailable(`No app actions for ${appName}`);
    if (appName === 'Finder') return showFinder();

    const choices = registry[appName].map(([key, description, kind, modifiers, character]) => {
      const item = { description, key, icon: actionIcon(appName, key) };
      item.callback = () => {
        if (usageTracker && typeof usageTracker.record === 'function') usageTracker.record(`app-actions:${appName}`, key, description);
        if (kind === 'key') {
          if (!app.activate()) return unavailable(`Could not activate ${appName}`);
          if (appName === 'MailMate') return hs.timer.doAfter(0.1, () => hs.eventtap.keyStroke(modifiers, character));
          return hs.eventtap.keyStroke(modifiers, character);
        }
        if (kind === 'toolbar') {
          return require('./toolbar-button.js').clickToolbarButton({
            hs, app, appName, name: modifiers, onMissing: unavailable,
          });
        }
        if (kind === 'menu') {
          if (!app.activate()) return unavailable(`Could not activate ${appName}`);
          const path = modifiers;
          return hs.timer.doAfter(0.1, () => {
            if (typeof app.selectMenuItemByPath !== 'function' || !app.selectMenuItemByPath(path)) {
              unavailable(`${appName}: ${path.join(' › ')} is not available here`);
            }
          });
        }
        if (kind === 'sequence:mailmateMarkAllAsRead') {
          if (!app.activate()) return unavailable(`Could not activate ${appName}`);
          return hs.timer.doAfter(0.1, () => {
            hs.eventtap.keyStroke(['cmd'], 'a');
            hs.timer.doAfter(0.1, () => hs.eventtap.keyStroke(['cmd', 'shift'], 'u'));
          });
        }
        if (kind.startsWith('adapter:')) {
          if (!app.activate()) return unavailable(`Could not activate ${appName}`);
          return invokeAdapter(kind.slice(8));
        }
        if (kind.startsWith('sequence:')) {
          if (!app.activate()) return unavailable(`Could not activate ${appName}`);
          return invokeAdapter(kind.slice(9));
        }
        return unavailable(kind.slice('unavailable: '.length));
      };
      return item;
    });

    return present(app, appName, choices);
  }

  function actionIcon(appName, key) {
    const bundleID = actionIcons[appName] && actionIcons[appName][key];
    if (!bundleID || typeof GridCraft.Icon.forApplication !== 'function') return null;
    return GridCraft.Icon.forApplication(bundleID, true) || null;
  }

  function showFinder() {
    if (!GridCraft || !gridConfig) return unavailable('Finder actions require GridCraft and gridConfig');
    let pending;
    try {
      const folderActions = require('../grids/folders.js');
      pending = folderActions.createFolderActions({ GridCraft, gridConfig, hs });
    } catch (error) {
      return unavailable(`Could not load Finder folder actions: ${String(error)}`);
    }
    return Promise.resolve(pending).then(rows => {
      const choices = [];
      rows.forEach(row => row.forEach(action => {
        if (!action || !action.key || !Array.isArray(action.classes) || action.classes.includes('empty')) return;
        choices.push({
          key: action.key,
          description: action.description,
          icon: action.icon,
          callback: () => {
            if (usageTracker && typeof usageTracker.record === 'function') {
              usageTracker.record('app-actions:Finder', action.key, action.description);
            }
            return action.handler();
          },
        });
      }));
      return present(null, 'Finder Actions', choices);
    }).catch(error => unavailable(`Could not load Finder folder actions: ${String(error)}`));
  }

  function present(app, appName, choices) {
    if (currentGrid && !currentGrid.destroyed) currentGrid.destroy();
    const appIcon = app && app.bundlePath && typeof GridCraft.Icon.fromMacIcon === 'function'
      ? GridCraft.Icon.fromMacIcon(app.bundlePath)
      : null;
    const rows = choices.reduce((result, choice, index) => {
      if (index % 3 === 0) result.push([]);
      result[result.length - 1].push(GridCraft.Action.new({
        key: choice.key,
        description: choice.description,
        icon: choice.icon || appIcon || GridCraft.Icon.phosphor('app-window', 'regular'),
        handler: choice.callback,
      }));
      return result;
    }, []);
    currentGrid = GridCraft.Grid.new(
      [], null, rows, `${appName} Actions`, gridConfig.createGridConfig(GridCraft),
    );
    currentGrid.start();
    return currentGrid;
  }

  function detail(kind) {
    if (kind === 'key') return 'Send the mapped app-local keystroke';
    if (kind === 'menu') return 'Click the mapped menu item';
    if (kind === 'toolbar') return 'Click the named toolbar button';
    if (kind === 'sequence:mailmateMarkAllAsRead') return 'Select all messages, then mark them as read';
    if (kind.startsWith('adapter:')) {
      const name = kind.slice(8);
      if (['safariOpenInChrome', 'safariAddToThings', 'chromeOpenInSafari', 'chromeCopyURL'].includes(name)) {
        return 'Uses AppleScript, a script or the pasteboard';
      }
      if (Object.prototype.hasOwnProperty.call(mailmateMacros, name)) return 'Runs a Keyboard Maestro macro';
      if (Object.prototype.hasOwnProperty.call(sparkActions, name)) return 'Captures the selected email with Spark copy shortcuts and the spark CLI';
      return `Requires injected adapter: ${name}`;
    }
    if (kind.startsWith('sequence:')) return `Requires injected adapter: ${kind.slice(9)}`;
    return kind.slice('unavailable: '.length);
  }
  function invokeAdapter(name) {
    const injected = adapters[name];
    if (typeof injected === 'function') {
      return injected();
    }
    if (name === 'safariOpenInChrome') return openTabIn('Safari', 'current tab', 'com.google.Chrome', 'Chrome');
    if (name === 'chromeOpenInSafari') return openTabIn('Google Chrome', 'active tab', 'com.apple.Safari', 'Safari');
    if (name === 'safariAddToThings') return runScript(gridConfig && gridConfig.paths && gridConfig.paths.safari_things, 'Things');
    if (name === 'chromeCopyURL') return copyChromeURL();
    if (Object.prototype.hasOwnProperty.call(sparkActions, name)) return runSparkAction(sparkActions[name]);
    if (Object.prototype.hasOwnProperty.call(mailmateMacros, name)) return runMailmateMacro(mailmateMacros[name]);
    return unavailable(`Missing adapter: ${name}`);
  }
  function runSparkAction(method) {
    let spark;
    try {
      spark = require('./spark-mail.js').create({ hs });
    } catch (error) {
      return unavailable(`Could not load Spark Mail actions: ${String(error)}`);
    }
    return spark[method]();
  }
  // Opens the front tab's address of `fromApp` in the browser `toBundle`. It opens
  // that browser directly, so the link router (modules/browser-router.js) can't
  // send it back.
  function openTabIn(fromApp, tabName, toBundle, toName) {
    if (!hs.osascript || typeof hs.osascript.applescript !== 'function' ||
        !hs.urlevent || typeof hs.urlevent.openURLWithBundle !== 'function') {
      return unavailable('AppleScript and openURLWithBundle are unavailable');
    }
    const script = `tell application "${fromApp}" to return URL of ${tabName} of front window`;
    return hs.osascript.applescript(script).then(result => {
      const url = result && result.success && typeof result.result === 'string' ? result.result.trim() : '';
      if (!/^(https?|file):/i.test(url)) return unavailable(`${fromApp}'s front tab has no web address to open`);
      return hs.urlevent.openURLWithBundle(url, toBundle) ? true : unavailable(`${toName} could not open ${url}`);
    }).catch(error => unavailable(`Could not read ${fromApp}'s front tab: ${String(error)}`));
  }
  function runMailmateMacro(setting) {
    const macros = gridConfig && gridConfig.keyboardMaestro && gridConfig.keyboardMaestro.mailmate;
    const url = macros && macros[setting];
    if (typeof url !== 'string' || !url.startsWith('kmtrigger://')) {
      return unavailable(`Set keyboardMaestro.mailmate.${setting} in config/user.js`);
    }
    if (!hs.urlevent || typeof hs.urlevent.openURL !== 'function') return unavailable('hs.urlevent.openURL is unavailable');
    return hs.urlevent.openURL(url) ? true : unavailable(`Keyboard Maestro did not run ${url}`);
  }
  function runScript(path, label) {
    if (typeof path !== 'string' || !path) return unavailable(`Missing configured ${label} script path`);
    if (!hs.task || typeof hs.task.runAsync !== 'function') return unavailable('hs.task.runAsync is unavailable');
    return hs.task.runAsync('/usr/bin/osascript', [path], {}).then(result => {
      if (result && result.exitCode === 0) return true;
      return unavailable(`${label} script failed${result && result.stderr ? `: ${result.stderr}` : ''}`);
    }).catch(error => unavailable(`${label} script failed: ${String(error)}`));
  }
  function copyChromeURL() {
    if (!hs.osascript || typeof hs.osascript.applescript !== 'function' ||
        !hs.pasteboard || typeof hs.pasteboard.writeString !== 'function') {
      return unavailable('Documented AppleScript and pasteboard APIs are unavailable');
    }
    const script = 'tell application "Google Chrome" to get URL of active tab of window 1';
    return hs.osascript.applescript(script).then(result => {
      if (!result || !result.success || typeof result.result !== 'string') {
        return unavailable('Could not read the active Chrome URL');
      }
      const ok = hs.pasteboard.writeString(result.result.replace(/\r?\n+$/, ''));
      return ok ? true : unavailable('Could not write the Chrome URL to the pasteboard');
    }).catch(error => unavailable(`Could not copy the Chrome URL: ${String(error)}`));
  }
  function unavailable(message) {
    if (typeof options.onUnavailable === 'function') return options.onUnavailable(message);
    if (typeof console !== 'undefined' && console.warn) console.warn(`[app-actions] ${message}`);
    return false;
  }
  return { show };
}

module.exports = { create, registry, actionIcons };
