'use strict';

// Inert until createResizeGrid() is called: no hotkeys or grid objects at require time.
const GRIDPARTS = 30;
const HISTORY_WINDOWS = 100;
const HISTORY_FRAMES = 100;

// `centredSquare(win)`, when given, adds a "Centred Square" card on g. The cycle
// itself (full -> 18/24 -> 12/24, centred) lives in MiroWindowsManager.spoon2; the
// caller injects it so this bundle requires nothing outside itself.
function createResizeActions({ GridCraft, hs, HSRect, centredSquare = null }) {
  if (!GridCraft || !GridCraft.Action || typeof GridCraft.Action.new !== 'function') {
    throw new Error('GridCraft.Action.new is required');
  }
  if (!GridCraft.Icon || typeof GridCraft.Icon.phosphor !== 'function') {
    throw new Error('GridCraft.Icon.phosphor is required');
  }
  if (!hs || !hs.window || typeof hs.window.focusedWindow !== 'function') {
    throw new Error('hs.window.focusedWindow is required');
  }
  if (!hs.mouse || typeof hs.mouse.setAbsolutePosition !== 'function') {
    throw new Error('hs.mouse.setAbsolutePosition is required');
  }
  if (typeof HSRect !== 'function') {
    throw new Error('HSRect constructor is required');
  }
  if (centredSquare !== null && typeof centredSquare !== 'function') {
    throw new Error('centredSquare must be a function of the focused window');
  }

  const history = [];
  const icon = (name) => GridCraft.Icon.phosphor(name, 'regular');
  const focused = () => {
    const win = hs.window.focusedWindow();
    if (!win) {
      if (hs.notify && typeof hs.notify.show === 'function') hs.notify.show('Window Resize', 'No focused window!');
      else console.warn('[Window Resize] No focused window!');
    }
    return win;
  };
  const frameOf = (win) => {
    const frame = win.frame;
    return { x: frame.x, y: frame.y, w: frame.w, h: frame.h };
  };
  const setFrame = (win, frame) => win.moveAndResize(new HSRect(frame.x, frame.y, frame.w, frame.h));
  const stash = (win, frameSnapshot = frameOf(win)) => {
    const id = win.id;
    let entry = history.find((item) => item.id === id);
    if (entry) {
      history.splice(history.indexOf(entry), 1);
      history.unshift(entry);
    } else {
      entry = { id, frames: [] };
      history.unshift(entry);
      if (history.length > HISTORY_WINDOWS) history.pop();
    }
    entry.frames.unshift(frameSnapshot);
    if (entry.frames.length > HISTORY_FRAMES) entry.frames.pop();
  };
  const action = (key, description, iconName, handler, mode = {}) => GridCraft.Action.new({
    key, description, icon: icon(iconName), handler,
    ...(mode.persistent ? { persistent: true } : {}),
    ...(mode.repeatable ? { repeatable: true } : {}),
  });
  const move = (direction) => () => {
    const win = focused(); if (!win) return;
    const screen = win.screen; if (!screen) return;
    const sf = screen.fullFrame;
    const f = frameOf(win);
    const dx = direction === 'left' ? -sf.w / GRIDPARTS : direction === 'right' ? sf.w / GRIDPARTS : 0;
    const dy = direction === 'up' ? -sf.h / GRIDPARTS : direction === 'down' ? sf.h / GRIDPARTS : 0;
    setFrame(win, { x: f.x + dx, y: f.y + dy, w: f.w, h: f.h });
  };
  const snap = (kind) => () => {
    const win = focused(); if (!win) return;
    const screen = win.screen; if (!screen) return;
    stash(win);
    const s = screen.fullFrame;
    const halfW = s.w / 2, halfH = s.h / 2;
    const frames = {
      left: { x: s.x, y: s.y, w: halfW, h: s.h },
      top: { x: s.x, y: s.y, w: s.w, h: halfH },
      bottom: { x: s.x, y: s.y + halfH, w: s.w, h: halfH },
      right: { x: s.x + halfW, y: s.y, w: halfW, h: s.h },
      nw: { x: s.x, y: s.y, w: halfW, h: halfH },
      sw: { x: s.x, y: s.y + halfH, w: halfW, h: halfH },
      se: { x: s.x + halfW, y: s.y + halfH, w: halfW, h: halfH },
      ne: { x: s.x + halfW, y: s.y, w: halfW, h: halfH },
      fullscreen: { x: s.x, y: s.y, w: s.w, h: s.h },
    };
    if (kind === 'center') {
      const f = frameOf(win);
      setFrame(win, { x: s.x + (s.w - f.w) / 2, y: s.y + (s.h - f.h) / 2, w: f.w, h: f.h });
    } else setFrame(win, frames[kind]);
  };
  const resize = (expand) => () => {
    const win = focused(); if (!win) return;
    const s = win.screen && win.screen.fullFrame; if (!s) return;
    const f = frameOf(win), x = s.w / GRIDPARTS, y = s.h / GRIDPARTS;
    const sign = expand ? -1 : 1;
    setFrame(win, { x: f.x + sign * x, y: f.y + sign * y, w: f.w - sign * 2 * x, h: f.h - sign * 2 * y });
  };
  // Match v1 moveToScreen: clip to the source screen, convert to unit coordinates,
  // map onto the target screen, then floor the resulting frame.
  const moveMonitor = () => {
    const win = focused(); if (!win) return false;
    const source = win.screen;
    if (!source || typeof source.next !== 'function') return false;
    const target = source.next();
    if (!target || target.uuid === source.uuid) return false;
    const sf = source.frame, tf = target.frame;
    const validDimensions = (rect) => rect &&
      Number.isFinite(rect.x) && Number.isFinite(rect.y) &&
      Number.isFinite(rect.w) && rect.w > 0 &&
      Number.isFinite(rect.h) && rect.h > 0;
    if (!validDimensions(sf) || !validDimensions(tf)) return false;
    const sourceRect = new HSRect(sf.x, sf.y, sf.w, sf.h);
    const windowFrame = frameOf(win);
    const windowRect = new HSRect(windowFrame.x, windowFrame.y, windowFrame.w, windowFrame.h);
    const unitRect = windowRect.toUnitRect(sourceRect);
    if (!unitRect || !validDimensions(unitRect)) return false;
    const targetRect = new HSRect(tf.x, tf.y, tf.w, tf.h);
    const mapped = unitRect.fromUnitRect(targetRect).floor();
    const targetFrame = { x: mapped.x, y: mapped.y, w: mapped.w, h: mapped.h };
    if (!validDimensions(targetFrame)) return false;
    const before = frameOf(win);
    if (!setFrame(win, targetFrame)) return false;
    stash(win, before);
    return true;
  };
  const historyStep = (redo) => () => {
    const win = focused(); if (!win) return;
    const entry = history.find((item) => item.id === win.id); if (!entry || !entry.frames.length) return;
    const idx = history.indexOf(entry); if (idx > 0) { history.splice(idx, 1); history.unshift(entry); }
    const frame = redo ? entry.frames[entry.frames.length - 1] : entry.frames[0];
    setFrame(win, frame);
    if (redo) { entry.frames.pop(); entry.frames.unshift(frame); }
    else { entry.frames.shift(); entry.frames.push(frame); }
  };
  const cycleSquare = () => {
    const win = focused(); if (!win) return false;
    const before = frameOf(win);
    if (!centredSquare(win)) return false;
    stash(win, before);
    return true;
  };
  const centerCursor = () => {
    const win = focused(); if (!win) return;
    const f = frameOf(win);
    hs.mouse.setAbsolutePosition(f.x + f.w / 2, f.y + f.h / 2);
  };

  return [
    [action('a','Move Left','arrow-left',move('left'),{repeatable:true}), action('w','Move Up','arrow-up',move('up'),{repeatable:true}), action('s','Move Down','arrow-down',move('down'),{repeatable:true}), action('d','Move Right','arrow-right',move('right'),{repeatable:true})],
    [action('h','Left Half','align-left',snap('left'),{persistent:true}), action('k','Top Half','align-top',snap('top'),{persistent:true}), action('j','Bottom Half','align-bottom',snap('bottom'),{persistent:true}), action('l','Right Half','align-right',snap('right'),{persistent:true})],
    [action('y','NW Corner','arrow-up-left',snap('nw'),{persistent:true}), action('u','SW Corner','arrow-down-left',snap('sw'),{persistent:true}), action('i','SE Corner','arrow-down-right',snap('se'),{persistent:true}), action('o','NE Corner','arrow-up-right',snap('ne'),{persistent:true})],
    [action('f','Fullscreen','arrows-out',snap('fullscreen'),{persistent:true}), action('c','Center','target',snap('center'),{persistent:true}), action('=','Expand','arrows-out-simple',resize(true),{repeatable:true}), action('-','Shrink','arrows-in-simple',resize(false),{repeatable:true}),
      ...(centredSquare ? [action('g','Centred Square','app-window',cycleSquare,{persistent:true})] : [])],
    [action('space','Next Monitor','monitor',moveMonitor,{persistent:true}), action('[','Undo','arrow-counter-clockwise',historyStep(false),{persistent:true}), action(']','Redo','arrow-clockwise',historyStep(true),{persistent:true}), action('`','Center Cursor','cursor',centerCursor,{persistent:true})],
  ];
}

function createResizeGrid({ GridCraft, gridConfig, hs, HSRect, centredSquare = null }) {
  if (!GridCraft || !GridCraft.Grid || typeof GridCraft.Grid.new !== 'function') throw new Error('GridCraft.Grid.new is required');
  if (!gridConfig || !gridConfig.hotkeys || !gridConfig.hotkeys.hyper || typeof gridConfig.createGridConfig !== 'function') {
    throw new Error('gridConfig.hotkeys.hyper and createGridConfig are required');
  }
  gridConfig.keybindings.registerGrid('hyper', 'r', 'Window Resize', 'Move, resize, snap windows');
  return GridCraft.Grid.new(gridConfig.hotkeys.hyper, 'r', createResizeActions({ GridCraft, hs, HSRect, centredSquare }),
    'Window Resize', gridConfig.createGridConfig(GridCraft));
}

module.exports = { createResizeActions, createResizeGrid };
