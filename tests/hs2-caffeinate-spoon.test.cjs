const test = require('node:test');
const assert = require('node:assert/strict');
const { createCaffeinateSpoonAdapter, createCaffeinateActions } = require('../modules/coffee.js');

function makeApi() {
  const timers = [];
  const api = {
    timer: {
      doAfter: (seconds, callback) => {
        const timer = {
          seconds,
          callback,
          stopped: false,
          stopCalls: 0,
          stop() { this.stopped = true; this.stopCalls += 1; return this; },
          fire() { if (!this.stopped) { this.stopped = true; this.callback(); } },
        };
        timers.push(timer);
        return timer;
      },
    },
  };
  const transitions = [];
  const spoon = {
    active: false,
    setState(value) {
      if (value === this.active) return;
      this.active = value;
      transitions.push(value);
    },
  };
  return { api, spoon, timers, transitions };
}

test('Caffeine Spoon adapter is inert until selected and schedules minute durations in seconds', () => {
  const { api, spoon, timers, transitions } = makeApi();
  const caffeinate = createCaffeinateSpoonAdapter(spoon, api);
  assert.equal(timers.length, 0);
  assert.deepEqual(transitions, []);
  assert.deepEqual(caffeinate.getState(), { timerActive: false, generation: 0 });

  caffeinate.startSession(15);
  assert.deepEqual(timers.map(timer => timer.seconds), [900]);
  assert.equal(spoon.active, true);
  assert.deepEqual(transitions, [true]);
  timers[0].fire();
  assert.equal(spoon.active, false);
  assert.deepEqual(transitions, [true, false]);
  assert.deepEqual(caffeinate.getState(), { timerActive: false, generation: 2 });
});

test('timed sessions replace their expiry and stale callbacks cannot end a newer session', () => {
  const { api, spoon, timers, transitions } = makeApi();
  const caffeinate = createCaffeinateSpoonAdapter(spoon, api);
  caffeinate.startSession(15);
  const oldCallback = timers[0].callback;
  caffeinate.startSession(30);
  assert.equal(timers[0].stopped, true);
  assert.equal(timers[1].seconds, 1800);

  oldCallback();
  assert.equal(spoon.active, true, 'an obsolete timer must not turn off the newer session');
  timers[1].fire();
  assert.equal(spoon.active, false);
  assert.deepEqual(transitions, [true, false]);
});

test('indefinite mode cancels a timed expiry; Stop cancels and disables the Spoon', () => {
  const { api, spoon, timers, transitions } = makeApi();
  const caffeinate = createCaffeinateSpoonAdapter(spoon, api);
  caffeinate.startSession(60);
  caffeinate.startSession();
  assert.equal(timers[0].stopped, true);
  assert.deepEqual(caffeinate.getState(), { timerActive: false, generation: 2 });
  assert.equal(spoon.active, true);

  caffeinate.endSession();
  assert.equal(spoon.active, false);
  assert.deepEqual(transitions, [true, false]);
});

test('invalid durations fail closed', () => {
  const { api, spoon, timers, transitions } = makeApi();
  const caffeinate = createCaffeinateSpoonAdapter(spoon, api);
  for (const minutes of [0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => caffeinate.startSession(minutes), /positive safe integer/);
  }
  assert.equal(timers.length, 0);
  assert.deepEqual(transitions, []);
});

test('Actions Grid Caffeinate choices route to the Spoon for timed, indefinite, and stop actions', () => {
  const { api, spoon, timers, transitions } = makeApi();
  const caffeinate = createCaffeinateSpoonAdapter(spoon, api);
  const specs = [];
  const usage = [];
  const GridCraft = {
    Action: { new: spec => { specs.push(spec); return spec; } },
    Icon: { phosphor: () => null },
  };
  const rows = createCaffeinateActions({
    GridCraft,
    coffee: caffeinate,
    usageTracker: { record: (...args) => usage.push(args) },
  });
  assert.equal(rows.length, 3);
  assert.equal(timers.length, 0, 'building the submenu must not activate Caffeine');
  assert.deepEqual(transitions, []);

  const actions = Object.fromEntries(specs.map(spec => [spec.key, spec]));
  const timedChoices = [['1', 900], ['2', 1800], ['3', 3600], ['4', 7200], ['5', 18000]];
  for (const [key, seconds] of timedChoices) {
    actions[key].handler();
    assert.equal(timers.at(-1).seconds, seconds);
  }
  assert.ok(timers.slice(0, -1).every(timer => timer.stopped), 'choosing another duration stops the previous expiry');

  actions.i.handler();
  assert.equal(timers.at(-1).stopped, true, 'indefinite selection cancels the previous expiry');
  assert.equal(spoon.active, true);
  actions.s.handler();
  assert.equal(spoon.active, false);
  assert.deepEqual(usage, [
    ['caffeinate', '1', '15 minutes'],
    ['caffeinate', '2', '30 minutes'],
    ['caffeinate', '3', '1 hour'],
    ['caffeinate', '4', '2 hours'],
    ['caffeinate', '5', '5 hours'],
    ['caffeinate', 'i', 'Indefinitely'],
    ['caffeinate', 's', 'Stop Caffeinate'],
  ]);
});

// --- Adapter over the real Coffee controller -------------------------------
//
// The Actions Grid drives Coffee through the adapter. Timed choices must become
// timed Coffee sessions: an indefinite Coffee session plus an in-memory adapter
// timer shows no countdown, and a reload (a full relaunch on this machine) drops
// the timer while restoring the saved indefinite session, so the Mac never sleeps.
const { createCoffee } = require('../modules/coffee.js');

function makeCoffeeApi(store = {}) {
  const assertions = [];
  const intervals = [];
  const afters = [];
  const api = {
    application: { matchingBundleID: () => false },
    power: {
      preventSleep: type => { assertions.push(type); return true; },
      allowSleep: type => { assertions.splice(assertions.indexOf(type), 1); },
      on() {}, off() {},
    },
    userdefaults: {
      get: key => (key in store ? JSON.parse(JSON.stringify(store[key])) : undefined),
      set: (key, value) => { store[key] = JSON.parse(JSON.stringify(value)); },
    },
    timer: {
      doEvery: (seconds, callback) => {
        const t = { seconds, callback, running: true, stop() { this.running = false; }, start() { this.running = true; } };
        intervals.push(t);
        return t;
      },
      doAfter: (seconds, callback) => {
        const t = { seconds, callback, stop() {} };
        afters.push(t);
        return t;
      },
    },
    menubar: {
      create: () => ({ title: '', setTooltip() {}, setMenu() {}, destroy() {} }),
    },
    ui: { textPrompt() { throw new Error('not used'); } },
  };
  return { api, store, assertions, intervals, afters };
}

/** The Spoon's public surface, as init.js hands it to the adapter. */
function spoonFacade(coffee) {
  return {
    setState: value => (value ? coffee.startSession() : coffee.endSession()),
    startSession: minutes => coffee.startSession(minutes),
    endSession: () => coffee.endSession(),
  };
}

function withClock(start, body) {
  const realNow = Date.now;
  let now = start;
  Date.now = () => now;
  try {
    return body(ms => { now += ms; });
  } finally {
    Date.now = realNow;
  }
}

test('a timed grid choice becomes a timed Coffee session with a countdown, not an indefinite one', () => {
  withClock(1_000_000, () => {
    const { api, store, afters } = makeCoffeeApi();
    const coffee = createCoffee(api);
    coffee.start();
    const adapter = createCaffeinateSpoonAdapter(spoonFacade(coffee), api);

    adapter.startSession(15);

    assert.equal(coffee.getState().session, 1_000_000 + 15 * 60_000, 'Coffee must own the 15-minute end time');
    assert.equal(store.Coffee.session, 1_000_000 + 15 * 60_000, 'the saved session must be timed, so a reload restores a timed session');
    assert.equal(afters.length, 0, 'no in-memory adapter timer: Coffee\'s own ticker handles expiry');
  });
});

test('a timed grid session survives a reload and still expires, releasing the sleep assertion', () => {
  withClock(1_000_000, advance => {
    const store = {};
    const first = makeCoffeeApi(store);
    const coffee = createCoffee(first.api);
    coffee.start();
    createCaffeinateSpoonAdapter(spoonFacade(coffee), first.api).startSession(15);

    // Reload: the process is gone; a new controller starts from the saved store.
    advance(5 * 60_000);
    const second = makeCoffeeApi(store);
    const restored = createCoffee(second.api);
    restored.start();
    assert.equal(restored.getState().session, 1_000_000 + 15 * 60_000);
    assert.deepEqual(second.assertions, ['systemIdle']);

    advance(10 * 60_000);
    second.intervals.at(-1).callback();
    assert.equal(restored.getState().session, null, 'the restored session must end at its original time');
    assert.deepEqual(second.assertions, [], 'and let the Mac sleep again');
    assert.equal(store.Coffee.session, undefined);
  });
});

test('Indefinitely and Stop through the adapter drive the real Coffee session', () => {
  withClock(1_000_000, () => {
    const { api, assertions } = makeCoffeeApi();
    const coffee = createCoffee(api);
    coffee.start();
    const adapter = createCaffeinateSpoonAdapter(spoonFacade(coffee), api);

    adapter.startSession(30);
    adapter.startSession();
    assert.equal(coffee.getState().session, 0, 'Indefinitely replaces the timed session');
    adapter.endSession();
    assert.equal(coffee.getState().session, null);
    assert.deepEqual(assertions, []);
  });
});

test('with keepDisplayAwake, grid sessions hold the display assertion and Stop releases it', () => {
  withClock(1_000_000, () => {
    const { api, assertions } = makeCoffeeApi();
    const coffee = createCoffee(api);
    coffee.start();
    const facade = { ...spoonFacade(coffee), setKeepDisplayAwake: value => coffee.setKeepDisplayAwake(value) };
    const adapter = createCaffeinateSpoonAdapter(facade, api, { keepDisplayAwake: true });
    assert.equal(coffee.getState().keepDisplayAwake, false, 'constructing the adapter is inert');

    adapter.startSession(15);
    assert.deepEqual(assertions, ['display']);
    assert.equal(coffee.getState().keepDisplayAwake, true);

    adapter.startSession();
    assert.deepEqual(assertions, ['display'], 'Indefinitely keeps the display awake too');

    adapter.endSession();
    assert.deepEqual(assertions, []);
  });
});

test('without keepDisplayAwake, grid sessions keep only the system awake', () => {
  withClock(1_000_000, () => {
    const { api, assertions } = makeCoffeeApi();
    const coffee = createCoffee(api);
    coffee.start();
    createCaffeinateSpoonAdapter(spoonFacade(coffee), api).startSession(15);
    assert.deepEqual(assertions, ['systemIdle']);
  });
});

test('keepDisplayAwake fails closed on a target that cannot keep the display awake', () => {
  const { api, spoon } = makeApi();
  assert.throws(() => createCaffeinateSpoonAdapter(spoon, api, { keepDisplayAwake: true }), TypeError);
});

test('Coffee.spoon2 exposes setKeepDisplayAwake and passes adapter options through', () => {
  const Coffee = require('../Spoons/Coffee.spoon2/init.js');
  assert.equal(typeof Coffee.setKeepDisplayAwake, 'function');
  const { api } = makeApi();
  const adapter = Coffee.createCaffeinateAdapter(Coffee, api, { keepDisplayAwake: true });
  assert.equal(typeof adapter.startSession, 'function');
});
