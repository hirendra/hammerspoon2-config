'use strict';

// Notes grid (Hyper+N). Inert factory: requiring this file creates no grid or
// hotkeys. Its cards come from config/user.js (`notesGrid`).
const { requireGridCraft } = require('../modules/grid-cards.js');

function createNotesGrid({ GridCraft, gridConfig, hs }) {
  requireGridCraft(GridCraft, ['Grid.new', 'Action.new', 'Icon.fromMacIcon', 'Icon.phosphor']);
  if (!gridConfig || !gridConfig.hotkeys || !gridConfig.hotkeys.hyper ||
      typeof gridConfig.createGridConfig !== 'function' || !gridConfig.apps ||
      typeof gridConfig.apps.safari !== 'string' || typeof gridConfig.apps.devonthink !== 'string' ||
      !gridConfig.keybindings || !Array.isArray(gridConfig.keybindings.grids) ||
      typeof gridConfig.keybindings.registerGrid !== 'function') {
    throw new TypeError('gridConfig hotkeys, createGridConfig, Safari, DEVONthink targets, and keybindings registry are required');
  }
  if (!hs || !hs.eventtap || typeof hs.eventtap.keyStroke !== 'function' ||
      !hs.pasteboard || typeof hs.pasteboard.writeString !== 'function' ||
      !hs.urlevent || typeof hs.urlevent.openURL !== 'function' ||
      !hs.application || typeof hs.application.launchOrFocus !== 'function' ||
      !hs.task || typeof hs.task.runAsync !== 'function' ||
      !hs.timer || typeof hs.timer.doAfter !== 'function') {
    throw new Error('Required documented Hammerspoon 2 Notes APIs are unavailable');
  }

  const notify = require('../modules/notify.js').notifier(hs, 'Notes');
  const tracker = require('../modules/usage-tracker.js');
  const track = (key, description) => tracker.record('notes', key, description);
  // The cards come from config/user.js (`notesGrid`).
  const cards = require('../modules/grid-cards.js');
  const icon = spec => cards.iconFor(GridCraft, spec);
  const builtins = {
    clearClipboard: card => GridCraft.Action.new({
      key: card.key, description: card.name, icon: icon(card.icon),
      handler: () => {
        track(card.key, card.name);
        const written = hs.pasteboard.writeString('');
        notify(written ? 'Clipboard cleared — ready for capture' : 'Could not clear clipboard');
      },
    }),
    researchMode: card => GridCraft.Action.new({
      key: card.key, description: card.name, icon: icon(card.icon),
      handler: () => {
        track(card.key, card.name);
        hs.application.launchOrFocus(gridConfig.apps.safari).then(ok => {
          if (!ok) { notify('Could not open Safari'); return; }
          hs.timer.doAfter(0.5, () => {
            hs.task.runAsync('/usr/bin/open', ['-a', gridConfig.apps.devonthink], {}).then(result => {
              if (result.exitCode === 0) notify('Research Mode: Safari + DEVONthink');
              else notify(`Could not open DEVONthink (${result.exitCode})`);
            }).catch(error => notify(`Could not open DEVONthink: ${String(error)}`));
          });
        }).catch(error => notify(`Could not open Safari: ${String(error)}`));
      },
    }),
  };
  const kinds = {
    builtin: card => {
      if (!Object.prototype.hasOwnProperty.call(builtins, card.builtin)) {
        throw new TypeError(`Notes grid: unknown built-in '${card.builtin}' (known: ${Object.keys(builtins).join(', ')})`);
      }
      return builtins[card.builtin](card);
    },
    // Presses a shortcut, e.g. 'cmd+shift+ctrl+n', then shows `notice`.
    keys: card => GridCraft.Action.new({
      key: card.key, description: card.name, icon: icon(card.icon),
      handler: () => {
        track(card.key, card.name);
        const { mods, key } = cards.parseKeys(card.keys);
        hs.eventtap.keyStroke(mods, key);
        if (card.notice) notify(card.notice);
      },
    }),
    // Opens or focuses an app.
    app: card => {
      const action = GridCraft.Action.new({ key: card.key, application: card.app, description: card.name, icon: icon(card.icon) });
      const originalHandler = action.handler;
      action.handler = () => {
        track(card.key, card.name);
        return typeof originalHandler === 'function' ? originalHandler.call(action) : undefined;
      };
      return action;
    },
    // Opens a URL (a BetterTouchTool or Keyboard Maestro trigger, a web page), then shows `notice`.
    url: card => GridCraft.Action.new({
      key: card.key, description: card.name, icon: icon(card.icon),
      handler: () => {
        track(card.key, card.name);
        const opened = hs.urlevent.openURL(card.url);
        notify(opened ? (card.notice || card.name) : `${card.name} failed`);
      },
    }),
  };
  const rows = require('../config/index.js').notesGrid.map(row => row.map(card => {
    const kind = cards.kindOf(card, Object.keys(kinds), 'Notes grid');
    return kind ? kinds[kind](card) : GridCraft.Action.new({ key: card.key, empty: true });
  }));
  gridConfig.keybindings.registerGrid('hyper', 'n', 'Notes Grid', 'Quick access to notes and templates');
  return GridCraft.Grid.new(
    gridConfig.hotkeys.hyper,
    'n',
    rows,
    'Notes Grid',
    gridConfig.createGridConfig(GridCraft),
  );
}

module.exports = { createNotesGrid };
