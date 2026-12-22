'use strict';

// Super+K (or the Actions grid's Show Keys card) shows the keys you press at the
// bottom left of the screen, for screen recordings: chords by name with what they do
// ("Hyper+B · Chrome"), plain typing run together on one line, as KeyCastr does.
//
// A listen-only hs.eventtap watcher sees every key, including chords that
// Hammerspoon's own hotkeys consume; it never delays or changes a keystroke. Keys
// typed into password fields are hidden from it by macOS (secure input).
//
// Importing is inert; createKeyDisplay(...).start() binds the toggle chord, and the
// watcher runs only while the display is on.

const MOD_ORDER = ['cmd', 'ctrl', 'alt', 'shift']; // the order chords are written in
const SYMBOL_ORDER = ['ctrl', 'alt', 'shift', 'cmd']; // the order macOS draws ⌃⌥⇧⌘
const SYMBOLS = { ctrl: '⌃', alt: '⌥', shift: '⇧', cmd: '⌘' };
const GLYPHS = {
  return: '↩', enter: '⌤', escape: '⎋', tab: '⇥', space: '␣', delete: '⌫', forwarddelete: '⌦',
  left: '←', right: '→', up: '↑', down: '↓', home: '↖', end: '↘', pageup: '⇞', pagedown: '⇟',
};
const TAP_HYPER = 'f19'; // Karabiner sends F19 when Caps Lock is tapped on its own

const HOLD_SECONDS = 2.5;   // a line stays this long after its last key
const MERGE_SECONDS = 2;    // typing within this long of the last key joins its line
const MAX_LINES = 3;
const MAX_CHARS = 40;       // a typing line keeps its last this-many characters
const TEXT_SIZE = 26;
const LINE_HEIGHT = 36;
const PADDING = 16;
const BOTTOM_MARGIN = 90;
const LEFT_MARGIN = 40;

/** The modifiers that make a chord, in written order (fn and the rest are dropped). */
function chordMods(flags) {
  const set = new Set(Array.isArray(flags) ? flags : []);
  return MOD_ORDER.filter(mod => set.has(mod));
}

/** "cmd+ctrl+alt+shift+b": the form the Help grid and smoke snapshot use. */
function chordId(mods, name) {
  return [...mods, name].join('+');
}

function keyText(name) {
  if (GLYPHS[name]) return GLYPHS[name];
  if (/^f\d+$/.test(name)) return name.toUpperCase();
  if (name.length === 1) return name.toUpperCase();
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function modsText(mods) {
  const set = new Set(mods);
  if (['cmd', 'ctrl', 'alt', 'shift'].every(mod => set.has(mod))) return 'Hyper+';
  if (['cmd', 'ctrl', 'alt'].every(mod => set.has(mod)) && !set.has('shift')) return 'Super+';
  return SYMBOL_ORDER.filter(mod => set.has(mod)).map(mod => SYMBOLS[mod]).join('');
}

const printable = text => typeof text === 'string' && text.length > 0 && !/[\u0000-\u001f\u007f]/.test(text);

/**
 * What one key press shows: { kind: 'chord' | 'text', text }.
 * @param {{flags: string[], name?: string, characters?: string}} key
 * @param {Map<string, string>} [labels] chord id → what it does
 */
function describeKey({ flags, name, characters }, labels = new Map()) {
  const mods = chordMods(flags);
  const keyName = name || (printable(characters) ? characters.toLowerCase() : '?');
  const label = labels.get(chordId(mods, keyName));
  const commanded = mods.some(mod => mod !== 'shift');
  if (!mods.length && keyName === TAP_HYPER) {
    return { kind: 'chord', text: `Hyper (tap)${label ? ` · ${label}` : ''}` };
  }
  if (!commanded && !label && !/^f\d+$/.test(keyName)) {
    // Plain typing: what the key typed, or its glyph for return, arrows and the like.
    const text = GLYPHS[keyName] || (printable(characters) ? characters : keyText(keyName));
    return { kind: 'text', text };
  }
  return { kind: 'chord', text: `${modsText(mods)}${keyText(keyName)}${label ? ` · ${label}` : ''}` };
}

/** Adds a key to the lines on show; returns the new list. Times are in seconds. */
function addKey(lines, entry, now, { mergeSeconds = MERGE_SECONDS, maxLines = MAX_LINES, maxChars = MAX_CHARS } = {}) {
  const next = lines.slice();
  const last = next[next.length - 1];
  if (entry.kind === 'text' && last && last.kind === 'text' && now - last.at < mergeSeconds) {
    next[next.length - 1] = { kind: 'text', text: Array.from(last.text + entry.text).slice(-maxChars).join(''), at: now };
  } else {
    next.push({ kind: entry.kind, text: Array.from(entry.text).slice(-maxChars).join(''), at: now });
  }
  return next.slice(-maxLines);
}

/** The lines still showing at `now`. */
function expire(lines, now, holdSeconds = HOLD_SECONDS) {
  return lines.filter(line => now - line.at < holdSeconds);
}

/**
 * The box's frame and elements, bottom left of `screen`.
 * @param {Array<{text: string}>} lines
 * @param {{x: number, y: number, w: number, h: number}} screen
 * @param {(text: string) => number} measure text width in points
 */
function layout(lines, screen, measure) {
  const widest = Math.max(0, ...lines.map(line => Number(measure(line.text)) || 0));
  const w = Math.min(screen.w * 0.9, Math.ceil(widest) + 2 * PADDING + 8);
  const h = lines.length * LINE_HEIGHT + 2 * PADDING - 8;
  const frame = { x: screen.x + LEFT_MARGIN, y: screen.y + screen.h - h - BOTTOM_MARGIN, w, h };
  const elements = [{
    type: 'rectangle', action: 'fill', frame: { x: 0, y: 0, w, h },
    roundedRectRadii: { xRadius: 12, yRadius: 12 }, fillColor: { red: 0.08, green: 0.09, blue: 0.12, alpha: 0.82 },
  }];
  lines.forEach((line, index) => {
    const newest = index === lines.length - 1;
    elements.push({
      type: 'text', text: line.text, textSize: TEXT_SIZE, textAlignment: 'left',
      textColor: { red: 1, green: 1, blue: 1, alpha: newest ? 1 : 0.6 },
      frame: { x: PADDING, y: PADDING - 4 + index * LINE_HEIGHT, w: w - 2 * PADDING, h: LINE_HEIGHT },
    });
  });
  return { frame, elements };
}

const finiteFrame = frame => [frame.x, frame.y, frame.w, frame.h].every(Number.isFinite) && frame.w > 0 && frame.h > 0;

/**
 * @param {object} options
 * @param {object} [options.hs]
 * @param {string[]} options.mods  Toggle chord modifiers.
 * @param {string} options.key     Toggle chord key.
 * @param {string} [options.chord] For messages, e.g. "Super+K".
 * @param {Function} [options.checkChord] (mods, key, chord) → throws if the chord is taken.
 * @param {Map<string, string>} [options.labels] chord id → what it does (grids/apps-launchers.js helpLabels()).
 * @param {() => number} [options.clock] seconds; for tests.
 */
function createKeyDisplay({ hs = globalThis.hs, mods, key, chord = 'Key display chord', checkChord = () => {},
  labels = new Map(), clock = () => Date.now() / 1000 } = {}) {
  if (!hs || !hs.hotkey || typeof hs.hotkey.bind !== 'function' ||
      !hs.eventtap || typeof hs.eventtap.addWatcher !== 'function' || !hs.eventtap.eventTypes ||
      !hs.canvas || typeof hs.canvas.create !== 'function' ||
      !hs.timer || typeof hs.timer.doAfter !== 'function' || !hs.screen || typeof hs.screen.main !== 'function') {
    throw new Error('Key display needs hs.hotkey, hs.eventtap, hs.canvas, hs.timer and hs.screen');
  }
  if (!Array.isArray(mods) || typeof key !== 'string') throw new TypeError('Key display needs mods and key');

  let hotkey = null;
  let tap = null;
  let canvas = null;
  let timer = null;
  let lines = [];

  const names = () => (hs.keycodes && hs.keycodes.names) || {};
  const screenFrame = () => {
    const screen = (hs.mouse && typeof hs.mouse.getCurrentScreen === 'function' && hs.mouse.getCurrentScreen()) ||
      hs.screen.main() || (typeof hs.screen.primary === 'function' && hs.screen.primary());
    return screen && screen.frame;
  };

  const ensureCanvas = () => {
    if (canvas) return canvas;
    canvas = hs.canvas.create({ x: 0, y: 0, w: 10, h: 10 });
    if (!canvas) throw new Error('hs.canvas.create() returned nothing');
    if (typeof canvas.ignoreMouseEvents === 'function') canvas.ignoreMouseEvents(true);
    if (typeof canvas.level === 'function') canvas.level('assistiveTechHigh');
    if (typeof canvas.behaviorList === 'function') canvas.behaviorList(['canJoinAllSpaces', 'stationary', 'fullScreenAuxiliary']);
    return canvas;
  };

  const schedule = () => {
    if (timer) { timer.stop(); timer = null; }
    if (!lines.length) return;
    const next = Math.min(...lines.map(line => line.at + HOLD_SECONDS)) - clock();
    timer = hs.timer.doAfter(Math.max(0.05, next), () => { timer = null; render(); });
  };

  function render() {
    lines = expire(lines, clock());
    if (!lines.length) {
      if (canvas) canvas.hide();
      schedule();
      return;
    }
    const screen = screenFrame();
    if (!screen || !finiteFrame(screen)) return;
    const c = ensureCanvas();
    const measure = text => {
      const size = typeof c.minimumTextSize === 'function' ? c.minimumTextSize({ textSize: TEXT_SIZE }, text) : null;
      return size && Number.isFinite(size.w) ? size.w : Array.from(text).length * TEXT_SIZE * 0.6;
    };
    const { frame, elements } = layout(lines, screen, measure);
    // The native canvas treats a non-finite frame as fatal (see FadeLogo), so check first.
    if (!finiteFrame(frame)) return;
    c.setFrame(frame);
    c.replaceElements(elements);
    c.show();
    schedule();
  }

  const onKey = event => {
    try {
      const entry = describeKey({ flags: event.flags, name: names()[event.keyCode], characters: event.characters }, labels);
      lines = addKey(expire(lines, clock()), entry, clock());
      render();
    } catch (error) {
      console.warn(`[Key display] ${String(error)}`);
    }
  };

  const show = () => {
    if (tap) return true;
    tap = hs.eventtap.addWatcher([hs.eventtap.eventTypes.keyDown], onKey, true);
    if (!tap) throw new Error('hs.eventtap.addWatcher() returned nothing');
    tap.start();
    lines = addKey([], { kind: 'chord', text: `Showing keys · ${chord} hides them` }, clock());
    render();
    return true;
  };

  const hide = () => {
    if (tap) { tap.stop(); tap = null; }
    if (timer) { timer.stop(); timer = null; }
    if (canvas) { canvas.destroy(); canvas = null; }
    lines = [];
    return false;
  };

  /** Turns the display on or off; returns whether it is now on. */
  const toggle = () => (tap ? hide() : show());

  return {
    start() {
      if (hotkey) return this;
      checkChord(mods, key, chord);
      hotkey = hs.hotkey.bind(mods, key, toggle);
      if (!hotkey) throw new Error(`Could not bind ${chord}`);
      return this;
    },
    stop() {
      hide();
      if (hotkey) { hotkey.destroy(); hotkey = null; }
      return this;
    },
    toggle,
    isShowing: () => !!tap,
    getState() { return { active: !!hotkey, showing: !!tap, lines: lines.map(line => line.text) }; },
  };
}

module.exports = { createKeyDisplay, describeKey, addKey, expire, layout, chordMods, chordId };
