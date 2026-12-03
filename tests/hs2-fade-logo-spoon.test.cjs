'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const spoonPath = path.join(__dirname, '..', 'Spoons', 'FadeLogo.spoon2', 'init.js');
const FadeLogo = require(spoonPath);

function makeHarness() {
  const timers = [];
  const events = [];
  const canvas = {
    appendElements(elements) { events.push(['append', elements]); return this; },
    show(duration) { events.push(['show', duration]); return this; },
    hide(duration) { events.push(['hide', duration]); return this; },
    setFrame(frame) { events.push(['setFrame', frame]); return this; },
    setElementAttribute(index, key, value) { events.push(['element', index, key, value]); return this; },
    destroy(duration) { events.push(['destroy', duration]); },
  };
  const hs = {
    canvas: { create(frame) { events.push(['create', frame]); return canvas; } },
    screen: { main: () => ({ frame: { x: 0, y: 0, w: 1200, h: 800 } }) },
    timer: {
      doAfter(seconds, callback) {
        const timer = { seconds, callback, stopped: false, stop() { this.stopped = true; } };
        timers.push(timer);
        return timer;
      },
    },
  };
  const imageCalls = [];
  const HSImage = {
    fromAppBundle(...args) { imageCalls.push(args); return { kind: 'app-icon' }; },
    fromSymbol(name) { imageCalls.push(['symbol', name]); return { kind: 'symbol' }; },
  };
  return { hs, HSImage, timers, events, imageCalls, canvas };
}

test('FadeLogo package loads inert and starts a configured fading Hs2 app-icon animation', () => {
  const harness = makeHarness();
  const priorHs = globalThis.hs;
  const priorImage = globalThis.HSImage;
  try {
    globalThis.hs = harness.hs;
    globalThis.HSImage = harness.HSImage;
    FadeLogo.stop();
    assert.deepEqual(FadeLogo.getState(), { active: false, runTimerActive: false, fadeTimerActive: false, zoomTimerActive: false });
    assert.deepEqual(harness.events, [], 'requiring/configuring the Spoon must not create a canvas');

    FadeLogo.configure({ runTime: 1, fadeInTime: 0.3, fadeOutTime: 0.5, size: 200, zoom: false });
    FadeLogo.start();
    assert.deepEqual(harness.imageCalls[0], ['net.tenshu.Hammerspoon-2', 'hammer']);
    assert.ok(harness.events.some(([name]) => name === 'create'));
    assert.ok(harness.events.some(([name, duration]) => name === 'show' && duration === 0.3));
    assert.equal(harness.timers.length, 1);
    assert.equal(harness.timers[0].seconds, 1);

    harness.timers[0].callback();
    assert.ok(harness.events.some(([name, duration]) => name === 'hide' && duration === 0.5));
    assert.equal(harness.timers.length, 2);
    assert.equal(harness.timers[1].seconds, 0.5);
    harness.timers[1].callback();
    assert.ok(harness.events.some(([name]) => name === 'destroy'));
    assert.deepEqual(FadeLogo.getState(), { active: false, runTimerActive: false, fadeTimerActive: false, zoomTimerActive: false });
  } finally {
    FadeLogo.stop();
    if (priorHs === undefined) delete globalThis.hs; else globalThis.hs = priorHs;
    if (priorImage === undefined) delete globalThis.HSImage; else globalThis.HSImage = priorImage;
  }
});

test('FadeLogo stop cancels the scheduled run and destroys the canvas', () => {
  const harness = makeHarness();
  const priorHs = globalThis.hs;
  const priorImage = globalThis.HSImage;
  try {
    globalThis.hs = harness.hs;
    globalThis.HSImage = harness.HSImage;
    FadeLogo.configure({ runTime: 1, fadeInTime: 0.3, fadeOutTime: 0.5, size: 200, zoom: false });
    FadeLogo.start();
    const runtime = harness.timers[0];
    FadeLogo.stop();
    assert.equal(runtime.stopped, true);
    assert.ok(harness.events.some(([name, duration]) => name === 'destroy' && duration === undefined));
    assert.deepEqual(FadeLogo.getState(), { active: false, runTimerActive: false, fadeTimerActive: false, zoomTimerActive: false });
  } finally {
    FadeLogo.stop();
    if (priorHs === undefined) delete globalThis.hs; else globalThis.hs = priorHs;
    if (priorImage === undefined) delete globalThis.HSImage; else globalThis.HSImage = priorImage;
  }
});

test('zoom animation only ever hands finite frames to the native canvas', () => {
  // Regression test for a crash, not a cosmetic bug. scheduleZoom() used to be
  // called with the initial frame OBJECT as its scalar `start`, so
  // `start + (end - start) * eased` produced "[object Object]NaN" and
  // canvas.setFrame({w: "[object Object]NaN", ...}) terminated Hammerspoon 2 with
  // no JavaScript error and no crash report.
  //
  // Both earlier tests in this file configure `zoom: false`, while the Spoon's
  // own default is `zoom: true` — so the crashing path shipped untested. This
  // exercises it with zoom ON and asserts every value that reaches the canvas.
  const harness = makeHarness();
  const priorHs = globalThis.hs;
  const priorImage = globalThis.HSImage;
  const realNow = Date.now;
  try {
    globalThis.hs = harness.hs;
    globalThis.HSImage = harness.HSImage;
    // The easing reads Date.now(), so a synchronous loop would leave progress at
    // 0 and every frame identical. Drive a controlled clock instead, which also
    // lets us assert the interpolation actually moves.
    let clock = 1_000_000;
    Date.now = () => clock;

    FadeLogo.stop();
    FadeLogo.configure({ runTime: 1, fadeInTime: 0.3, fadeOutTime: 0.5, size: 200, zoom: true });
    FadeLogo.start();

    // start() schedules the zoom step as well as the runtime timer.
    let zoomTimer = harness.timers.find(timer => timer.seconds < 1);
    assert.ok(zoomTimer, 'zoom: true must schedule a zoom step');

    // Walk the 0.3s fade-in in 25ms steps, re-reading the timer each tick since
    // each step schedules the next one.
    for (let i = 0; i < 16 && zoomTimer; i += 1) {
      clock += 25;
      const before = harness.timers.length;
      zoomTimer.callback();
      zoomTimer = harness.timers.length > before ? harness.timers.at(-1) : null;
    }

    const frames = harness.events.filter(([name]) => name === 'setFrame').map(([, frame]) => frame);
    assert.ok(frames.length > 0, 'the zoom must actually resize the canvas');
    for (const frame of frames) {
      for (const key of ['x', 'y', 'w', 'h']) {
        assert.equal(typeof frame[key], 'number', `setFrame().${key} must be a number, got ${typeof frame[key]}`);
        assert.ok(Number.isFinite(frame[key]), `setFrame().${key} must be finite, got ${frame[key]}`);
      }
      assert.ok(frame.w > 0 && frame.h > 0, 'setFrame() must never pass a zero or negative side');
      // Square, and centred on the screen used by the harness (1200x800).
      assert.equal(frame.w, frame.h);
      assert.ok(Math.abs((frame.x + frame.w / 2) - 600) < 0.0001, 'must stay horizontally centred');
      assert.ok(Math.abs((frame.y + frame.h / 2) - 400) < 0.0001, 'must stay vertically centred');
    }

    // Element frames go to the native layer too, so they get the same guarantee.
    const elementFrames = harness.events
      .filter(([name, , key]) => name === 'element' && key === 'frame')
      .map(([, , , value]) => value);
    for (const frame of elementFrames) {
      for (const key of ['x', 'y', 'w', 'h']) {
        assert.ok(Number.isFinite(frame[key]), `element frame .${key} must be finite, got ${frame[key]}`);
      }
    }

    // The zoom grows the logo from 68% of its size up to the configured size,
    // monotonically, and stops there.
    assert.ok(frames.at(-1).w > frames[0].w, 'the logo should end larger than it started');
    assert.ok(frames.at(-1).w <= 200 + 0.0001, 'the zoom must not exceed the configured size');
    assert.ok(Math.abs(frames.at(-1).w - 200) < 0.0001, 'the zoom should finish at the configured size');
    for (let i = 1; i < frames.length; i += 1) {
      assert.ok(frames[i].w >= frames[i - 1].w - 0.0001, 'the zoom must not shrink mid-animation');
    }
  } finally {
    Date.now = realNow;
    FadeLogo.stop();
    if (priorHs === undefined) delete globalThis.hs; else globalThis.hs = priorHs;
    if (priorImage === undefined) delete globalThis.HSImage; else globalThis.HSImage = priorImage;
  }
});
