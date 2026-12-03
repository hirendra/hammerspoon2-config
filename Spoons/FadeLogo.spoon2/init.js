'use strict';

// Hs2 port of the active v1 FadeLogo startup effect. All window/timer work is
// deferred until start(); the icon is loaded from the installed Hs2 app bundle.
const HAMMERSPOON_2_BUNDLE_ID = 'net.tenshu.Hammerspoon-2';
const DEFAULTS = Object.freeze({
  runTime: 1.0,
  fadeInTime: 0.3,
  fadeOutTime: 0.5,
  size: 200,
  zoom: true,
});

let settings = { ...DEFAULTS };
let canvas = null;
let runTimer = null;
let fadeTimer = null;
let zoomTimer = null;
let generation = 0;

function validNonNegative(value, name) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new TypeError(`${name} must be a finite non-negative number`);
  }
}

function configure(options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('FadeLogo configuration must be an object');
  }
  const next = { ...settings, ...options };
  validNonNegative(next.runTime, 'runTime');
  validNonNegative(next.fadeInTime, 'fadeInTime');
  validNonNegative(next.fadeOutTime, 'fadeOutTime');
  if (!Number.isFinite(next.size) || next.size <= 0) throw new TypeError('size must be a positive finite number');
  if (typeof next.zoom !== 'boolean') throw new TypeError('zoom must be a boolean');
  settings = next;
  return module.exports;
}

function clearTimer(key) {
  const timer = key === 'run' ? runTimer : key === 'fade' ? fadeTimer : zoomTimer;
  if (!timer) return;
  if (key === 'run') runTimer = null;
  else if (key === 'fade') fadeTimer = null;
  else zoomTimer = null;
  timer.stop();
}

function destroyNow() {
  const activeCanvas = canvas;
  canvas = null;
  if (activeCanvas) activeCanvas.destroy();
}

// Animates the logo from startSide to endSide, held centred on `center`.
//
// All four of startSide, endSide, center.cx and center.cy are NUMBERS. An earlier
// version took the initial *frame object* here and then used it both as a scalar
// (`start + (end - start) * eased`) and as a frame (`start.x`), which produced
// `w: "[object Object]NaN"`. Handing that to the native hs.canvas.setFrame()
// terminated the whole app with no JavaScript error and no crash report, so the
// types here are not cosmetic.
function scheduleZoom(api, token, startSide, endSide, center, duration) {
  if (!settings.zoom || duration <= 0) return;
  for (const [value, name] of [[startSide, 'startSide'], [endSide, 'endSide'], [center.cx, 'center.cx'], [center.cy, 'center.cy']]) {
    if (!Number.isFinite(value)) throw new TypeError(`FadeLogo zoom needs a finite ${name}`);
  }
  const startedAt = Date.now();
  const interval = Math.min(1 / 30, duration / 8);
  const step = () => {
    if (!canvas || generation !== token) return;
    const progress = Math.min(1, (Date.now() - startedAt) / (duration * 1000));
    const eased = 1 - ((1 - progress) * (1 - progress));
    const side = startSide + (endSide - startSide) * eased;
    const frame = { x: center.cx - side / 2, y: center.cy - side / 2, w: side, h: side };
    // Last line of defence: the native canvas treats a non-finite frame as fatal,
    // so stop animating rather than pass one down. Abandoning the zoom leaves the
    // logo at its current size and the fade/destroy timers still do their work.
    if (![frame.x, frame.y, frame.w, frame.h].every(Number.isFinite) || side <= 0) {
      zoomTimer = null;
      console.error('[FadeLogo] abandoning zoom: computed a non-finite frame');
      return;
    }
    canvas.setFrame(frame);
    canvas.setElementAttribute(0, 'frame', { x: 0, y: 0, w: side, h: side });
    if (progress >= 1) {
      zoomTimer = null;
      return;
    }
    zoomTimer = api.timer.doAfter(interval, step);
    if (!zoomTimer || typeof zoomTimer.stop !== 'function') throw new Error('hs.timer.doAfter() did not return a stoppable zoom timer');
  };
  zoomTimer = api.timer.doAfter(interval, step);
  if (!zoomTimer || typeof zoomTimer.stop !== 'function') throw new Error('hs.timer.doAfter() did not return a stoppable zoom timer');
}

function start() {
  if (canvas) return module.exports;
  const api = globalThis.hs;
  const imageAPI = globalThis.HSImage;
  if (!api || !api.canvas || typeof api.canvas.create !== 'function' ||
      !api.screen || typeof api.screen.main !== 'function' ||
      !api.timer || typeof api.timer.doAfter !== 'function') {
    throw new TypeError('FadeLogo requires hs.canvas.create(), hs.screen.main(), and hs.timer.doAfter()');
  }
  if (!imageAPI || typeof imageAPI.fromAppBundle !== 'function') {
    throw new TypeError('FadeLogo requires HSImage.fromAppBundle()');
  }
  const screen = api.screen.main() || (api.screen.primary && api.screen.primary());
  const frame = screen && screen.frame;
  if (!frame || ![frame.x, frame.y, frame.w, frame.h].every(Number.isFinite) || frame.w <= 0 || frame.h <= 0) {
    throw new Error('FadeLogo could not determine a valid screen frame');
  }
  const image = imageAPI.fromAppBundle(HAMMERSPOON_2_BUNDLE_ID, 'hammer') ||
    (typeof imageAPI.fromSymbol === 'function' ? imageAPI.fromSymbol('hammer') : null);
  if (!image) throw new Error('FadeLogo could not load the Hammerspoon 2 app icon or hammer symbol');

  const token = ++generation;
  const finalSide = Math.min(settings.size, frame.w, frame.h);
  const initialSide = settings.zoom ? finalSide * 0.68 : finalSide;
  const cx = frame.x + frame.w / 2;
  const cy = frame.y + frame.h / 2;
  const initialFrame = { x: cx - initialSide / 2, y: cy - initialSide / 2, w: initialSide, h: initialSide };
  const finalFrame = { x: cx - finalSide / 2, y: cy - finalSide / 2, w: finalSide, h: finalSide };
  let created = null;
  try {
    created = api.canvas.create(initialFrame);
    if (!created || typeof created.appendElements !== 'function' || typeof created.show !== 'function' ||
        typeof created.hide !== 'function' || typeof created.destroy !== 'function') {
      throw new TypeError('hs.canvas.create() returned an incomplete canvas');
    }
    created.appendElements([{
      type: 'image', image,
      frame: { x: 0, y: 0, w: initialSide, h: initialSide },
      imageScaling: 'scaleProportionally', imageAlignment: 'center',
    }]);
    canvas = created;
    created.show(settings.fadeInTime);
    // Numbers, not frames — see scheduleZoom().
    scheduleZoom(api, token, initialSide, finalSide, { cx, cy }, settings.fadeInTime);
    runTimer = api.timer.doAfter(settings.runTime, () => {
      if (generation !== token || !canvas) return;
      runTimer = null;
      if (zoomTimer) clearTimer('zoom');
      canvas.setFrame(finalFrame);
      canvas.setElementAttribute(0, 'frame', { x: 0, y: 0, w: finalSide, h: finalSide });
      canvas.hide(settings.fadeOutTime);
      if (settings.fadeOutTime === 0) {
        destroyNow();
        return;
      }
      fadeTimer = api.timer.doAfter(settings.fadeOutTime, () => {
        if (generation !== token) return;
        fadeTimer = null;
        destroyNow();
      });
      if (!fadeTimer || typeof fadeTimer.stop !== 'function') throw new Error('hs.timer.doAfter() did not return a stoppable fade timer');
    });
    if (!runTimer || typeof runTimer.stop !== 'function') throw new Error('hs.timer.doAfter() did not return a stoppable runtime timer');
  } catch (error) {
    generation += 1;
    for (const key of ['run', 'fade', 'zoom']) {
      try { clearTimer(key); } catch (_) { /* best-effort cleanup after setup failure */ }
    }
    canvas = null;
    if (created) {
      try { created.destroy(); } catch (_) { /* preserve the setup error */ }
    }
    throw error;
  }
  return module.exports;
}

function stop() {
  generation += 1;
  let firstError = null;
  for (const key of ['run', 'fade', 'zoom']) {
    try { clearTimer(key); } catch (error) { if (!firstError) firstError = error; }
  }
  try { destroyNow(); } catch (error) { if (!firstError) firstError = error; }
  if (firstError) throw firstError;
  return module.exports;
}

function getState() {
  return { active: !!canvas, runTimerActive: !!runTimer, fadeTimerActive: !!fadeTimer, zoomTimerActive: !!zoomTimer };
}

module.exports = { configure, start, stop, getState };
