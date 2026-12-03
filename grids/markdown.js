'use strict';

// Markdown mode (Alt+M), as in Hammerspoon 1: select text in any app, press Alt+M,
// pick a format (b bold, i italic, s strike, c code, a <link>, h heading, q quote,
// t code block), and the formatted text is pasted over the selection. It goes
// through the clipboard, so the clipboard ends up holding the formatted text.
// Importing is inert; start() binds Alt+M.
const { requireGridCraft } = require('../modules/grid-cards.js');
const { notifier } = require('../modules/notify.js');

function createMarkdownActions({ GridCraft, selectionAdapter, notify } = {}) {
  requireGridCraft(GridCraft, ['Action.new']);
  if (!selectionAdapter || typeof selectionAdapter.transformSelectedText !== 'function') {
    throw new Error('selectionAdapter.transformSelectedText function is required');
  }
  if (notify !== undefined && typeof notify !== 'function') {
    throw new TypeError('notify must be a function when provided');
  }

  const wrap = delimiter => text => `${delimiter}${text}${delimiter}`;
  const prefix = marker => text => `${marker}${text}`;
  const transforms = {
    b: wrap('**'),
    i: wrap('*'),
    s: wrap('~~'),
    c: wrap('`'),
    a: text => `<${text}>`,
    h: prefix('# '),
    q: prefix('> '),
    t: text => `\`\`\`\n${text}\n\`\`\``,
  };

  const makeAction = (key, description) => GridCraft.Action.new({
    key,
    description,
    handler: () => selectionAdapter.transformSelectedText(transforms[key]),
  });

  return [
    [makeAction('b', 'Bold'), makeAction('i', 'Italic'), makeAction('s', 'Strikethrough')],
    [makeAction('c', 'Inline Code'), GridCraft.Action.new({
      key: 'l',
      description: 'Link (copy URL first)',
      handler: () => notify?.('Copy URL first, then select link text'),
    }), makeAction('a', 'Auto Link')],
    [makeAction('h', 'Header 1'), makeAction('q', 'Block Quote'), makeAction('t', 'Code Block')],
  ];
}

function createMarkdownGrid({ GridCraft, gridConfig, selectionAdapter, notify } = {}) {
  requireGridCraft(GridCraft, ['Grid.new']);
  if (!gridConfig || typeof gridConfig.createGridConfig !== 'function') {
    throw new Error('gridConfig.createGridConfig function is required');
  }

  return GridCraft.Grid.new(
    [],
    null,
    createMarkdownActions({ GridCraft, selectionAdapter, notify }),
    'Markdown Formatting',
    gridConfig.createGridConfig(GridCraft),
  );
}

function createMarkdownUtility({ GridCraft, gridConfig, hs } = {}) {
  if (!hs || !hs.application || typeof hs.application.frontmost !== 'function' ||
      !hs.pasteboard || typeof hs.pasteboard.readString !== 'function' ||
      typeof hs.pasteboard.writeString !== 'function' || typeof hs.pasteboard.changeCount !== 'number' ||
      !hs.eventtap || typeof hs.eventtap.keyStroke !== 'function' ||
      !hs.timer || typeof hs.timer.doAfter !== 'function' ||
      !hs.hotkey || typeof hs.hotkey.create !== 'function') {
    throw new Error('Required Hammerspoon 2 application, pasteboard, eventtap, timer, and hotkey APIs are unavailable');
  }

  const state = { previousApp: null, selectedText: null };
  const notify = notifier(hs, 'Markdown');
  const selectionAdapter = {
    transformSelectedText(transform) {
      if (!state.selectedText || !state.previousApp) {
        notify('No text was selected');
        return;
      }
      const transformed = transform(state.selectedText);
      state.previousApp.activate();
      hs.timer.doAfter(0.05, () => {
        if (hs.pasteboard.writeString(transformed)) hs.eventtap.keyStroke(['cmd'], 'v');
        else notify('Could not write formatted text to the pasteboard');
      });
    },
  };

  const grid = createMarkdownGrid({ GridCraft, gridConfig, selectionAdapter, notify });
  let hotkey = null;
  const captureAndShow = () => {
    state.previousApp = hs.application.frontmost();
    state.selectedText = null;
    if (!state.previousApp) {
      notify('No active application to return to');
      return;
    }
    const before = hs.pasteboard.changeCount;
    hs.eventtap.keyStroke(['cmd'], 'c');
    hs.timer.doAfter(0.1, () => {
      if (hs.pasteboard.changeCount > before) state.selectedText = hs.pasteboard.readString();
      if (state.selectedText) grid.start();
      else notify('No text selected');
    });
  };

  return {
    grid,
    start() {
      if (!hotkey) hotkey = hs.hotkey.create(['alt'], 'm', captureAndShow);
      if (!hotkey) throw new Error('Could not create Alt+M Markdown hotkey');
      if (!hotkey.enable()) throw new Error('Could not enable Alt+M Markdown hotkey');
      return this;
    },
    stop() {
      if (hotkey) hotkey.disable();
      grid.stop();
      return this;
    },
    getState() { return { active: !!hotkey && hotkey.enabled !== false }; },
  };
}

module.exports = { createMarkdownActions, createMarkdownGrid, createMarkdownUtility };
