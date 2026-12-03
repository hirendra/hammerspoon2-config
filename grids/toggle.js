'use strict';

// Inert factory for the v1 System Toggles grid, excluding Bluetooth/AirPods and
// Sidecar per scope. AppleScript and Keyboard Maestro actions run only on selection.
const { requireGridCraft } = require('../modules/grid-cards.js');

function createToggleActions({ GridCraft, gridConfig, hs = globalThis.hs } = {}) {
  requireGridCraft(GridCraft, ['Action.new', 'Icon.phosphor']);
  if (!gridConfig || !gridConfig.keyboardMaestro ||
      !['dnd_toggle'].every(key => typeof gridConfig.keyboardMaestro[key] === 'string')) {
    throw new TypeError('gridConfig Keyboard Maestro macro URLs are required');
  }
  if (!hs || !hs.audiodevice || typeof hs.audiodevice.defaultOutputDevice !== 'function' ||
      typeof hs.audiodevice.defaultInputDevice !== 'function' ||
      !hs.osascript || typeof hs.osascript.applescript !== 'function' ||
      !hs.urlevent || typeof hs.urlevent.openURL !== 'function' ||
      !hs.eventtap || typeof hs.eventtap.keyStrokesAsync !== 'function' ||
      !hs.application || typeof hs.application.matchingBundleID !== 'function') {
    throw new Error('Required documented Hammerspoon 2 toggle APIs are unavailable');
  }

  const tracker = require('../modules/usage-tracker.js');
  const system = require('../modules/system.js');
  const notify = (title, message) => require('../modules/notify.js').notifier(hs, title)(message);
  const empty = key => GridCraft.Action.new({ key, empty: true });
  const action = (key, description, icon, handler) => GridCraft.Action.new({
    // A string is a Phosphor glyph; an app's toggle passes that app's icon instead.
    key, description, icon: typeof icon === 'string' ? GridCraft.Icon.phosphor(icon, 'bold') : icon,
    handler: (...args) => {
      tracker.record('toggle', key, description);
      return handler(...args);
    },
  });
  const runAppleScript = (script, successMessage, failureLabel) =>
    hs.osascript.applescript(script).then(result => {
      const ok = !!(result && result.success);
      notify('System Toggle', ok ? successMessage : `${failureLabel} failed${result && result.raw ? `: ${result.raw}` : ''}`);
      return ok;
    }).catch(error => {
      notify('System Toggle', `${failureLabel} failed: ${String(error)}`);
      return false;
    });

  const speaker = action('k', 'Speaker Mute', 'speaker-x', () => {
    const device = hs.audiodevice.defaultOutputDevice();
    if (!device) { notify('Audio', 'No default output device'); return false; }
    device.muted = !device.muted;
    notify('Audio', device.muted ? 'Output Muted' : 'Output UnMuted');
    return true;
  });
  const microphone = action('m', 'Microphone Mute', 'microphone-slash', () => {
    const device = hs.audiodevice.defaultInputDevice();
    if (!device) { notify('Audio', 'No default input device'); return false; }
    device.inputMuted = !device.inputMuted;
    const message = device.inputMuted ? 'Mic muted · muted 🎤' : 'Mic unmuted · hot 🎤';
    notify('Microphone', message);
    return true;
  });
  const vpn = action('c', 'VPN Toggle', GridCraft.Icon.forApplication('com.fortinet.FortiClient', true), () => system.vpnToggle().then(ok => {
    if (ok) notify('VPN', 'Toggle request sent');
    return ok;
  }));
  const darkMode = action('l', 'Light/Dark Mode', 'sun', () => runAppleScript(
    'tell application "System Events" to tell appearance preferences to set dark mode to not dark mode',
    'Light/Dark Mode toggled', 'Light/Dark Mode toggle'
  ));
  const dock = action('d', 'Hide/Show Dock', 'rows', () => runAppleScript(
    'activate application "SystemUIServer"\ntell application "System Events" to tell dock preferences to set autohide to not autohide',
    'Dock autohide toggled', 'Dock toggle'
  ));
  const dnd = action('u', 'Do Not Disturb', 'moon', () => {
    const ok = hs.urlevent.openURL(gridConfig.keyboardMaestro.dnd_toggle);
    notify('Do Not Disturb', ok ? 'Toggle request sent' : 'DND Toggle Failed');
    return ok;
  });
  // The same native clearer as Hyper+` (modules/notifications.js); no Keyboard Maestro.
  let clearer = null;
  const clearNotifications = action('n', 'Clear Notifications', 'bell-slash', () => {
    if (!clearer) clearer = require('../modules/notifications.js').createNotificationClearer({ hs });
    return clearer.clear().then(result => result.cleared > 0 || result.failed === 0, error => {
      notify('Notifications', `Clear Notifications failed: ${String(error)}`);
      return false;
    });
  });
  // Runs talon_toggle.sh (config paths.talon_toggle), the script the Keyboard Maestro
  // "Talon Toggle" macro also runs for the Stream Deck, then plays Pop as that macro does.
  const talon = action('t', 'Talon Toggle', GridCraft.Icon.forApplication('com.talonvoice.Talon', true), () => {
    const script = gridConfig.paths && gridConfig.paths.talon_toggle;
    if (typeof script !== 'string' || !script) {
      notify('Talon', 'Set paths.talon_toggle in config/user.js');
      return false;
    }
    if (!hs.task || typeof hs.task.runAsync !== 'function') {
      notify('Talon', 'hs.task.runAsync is unavailable');
      return false;
    }
    return Promise.resolve(hs.task.runAsync(script, [], {})).then(result => {
      if (result && result.exitCode === 0) {
        const pop = hs.sound && typeof hs.sound.named === 'function' ? hs.sound.named('Pop') : null;
        if (pop) pop.play();
        return true;
      }
      const detail = String((result && (result.stderr || result.stdout)) || '').trim();
      notify('Talon', `Talon toggle failed${detail ? `: ${detail}` : ''}`);
      return false;
    }, error => {
      notify('Talon', `Talon toggle failed: ${String(error)}`);
      return false;
    });
  });
  const voiceControl = action('v', 'Voice Control', 'microphone', () => runAppleScript(
    'display notification "Toggling Voice Control" with title "Voice Control Toggle"\n' +
    'tell application "System Preferences" to reveal anchor "Dictation" of pane id "com.apple.preference.universalaccess"\n' +
    'delay 0.5\ntell application "System Events" to tell process "System Preferences" to click checkbox "Enable Voice Control" of group 1 of window "Accessibility"\n' +
    'tell application "System Preferences" to quit',
    'Voice Control toggled', 'Voice Control toggle'
  ));

  const browsers = [
    { id: 'com.brave.Browser', name: 'Brave Browser', tab: 'active tab', title: 'title' },
    { id: 'com.apple.Safari', name: 'Safari', tab: 'current tab', title: 'name' },
    { id: 'com.google.Chrome', name: 'Google Chrome', tab: 'active tab', title: 'title' },
  ];
  const browserLink = action('w', 'Browser Link Copy', 'link', () => {
    const attempt = index => {
      if (index >= browsers.length) {
        notify('Browser Link', 'No supported browser running');
        return Promise.resolve(false);
      }
      const browser = browsers[index];
      if (!hs.application.matchingBundleID(browser.id)) return attempt(index + 1);
      const script = `tell application "${browser.name}" to get {URL, ${browser.title}} of ${browser.tab} of window 1`;
      return hs.osascript.applescript(script).then(result => {
        const values = result && result.result;
        if (!result || !result.success || !Array.isArray(values) || values.length < 2) return attempt(index + 1);
        const markdownLink = `[${values[1]}](${values[0]})`;
        return hs.eventtap.keyStrokesAsync(markdownLink).then(() => {
          notify('Browser Link', 'Typed browser link');
          return true;
        }).catch(error => {
          notify('Browser Link', `Typing failed: ${String(error)}`);
          return false;
        });
      }).catch(error => {
        console.warn(`[Browser Link] AppleScript failed for ${browser.name}: ${String(error)}`);
        return attempt(index + 1);
      });
    };
    return attempt(0);
  });

  return [
    [empty('a'), speaker, microphone, vpn, empty('5')],
    [darkMode, dock, dnd, clearNotifications, empty('r')],
    [empty('s'), talon, voiceControl, empty('z'), browserLink],
    [empty('x'), empty('b'), empty('y'), empty('h'), empty('j')],
  ];
}

function createToggleGrid({ GridCraft, gridConfig, hs = globalThis.hs } = {}) {
  requireGridCraft(GridCraft, ['Grid.new']);
  if (!gridConfig || !gridConfig.hotkeys || !gridConfig.hotkeys.hyper ||
      typeof gridConfig.createGridConfig !== 'function') {
    throw new TypeError('gridConfig hotkeys.hyper and createGridConfig are required');
  }
  gridConfig.keybindings.registerGrid('hyper', '0', 'System Toggles', 'Audio, VPN, display, accessibility');
  return GridCraft.Grid.new(
    gridConfig.hotkeys.hyper,
    '0',
    createToggleActions({ GridCraft, gridConfig, hs }),
    'System Toggles',
    gridConfig.createGridConfig(GridCraft)
  );
}

module.exports = { createToggleActions, createToggleGrid };
