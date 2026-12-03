const test = require('node:test');
const assert = require('node:assert/strict');

function loadSystemWith(hs) {
  globalThis.hs = hs;
  for (const m of ['system', 'location', 'vpn', 'firewall']) delete require.cache[require.resolve(`../modules/${m}.js`)];
  return require('../modules/system.js');
}

test('Tailscale watcher refuses restart when failed-start cleanup left a watcher', () => {
  let watcherCreations = 0;
  let stopAttempts = 0;
  const hs = {
    network: {
      configurationWatcher() {
        watcherCreations++;
        return {
          setKeys() {},
          setCallback() {},
          start() {},
          stop() {
            stopAttempts++;
            throw new Error('simulated watcher cleanup failure');
          },
        };
      },
    },
    timer: { doAfter() { return null; } },
  };
  const system = loadSystemWith(hs);
  const controller = system.createTailscaleDNSWatcher();

  assert.throws(() => controller.start(), /Initial sync timer API/);
  assert.equal(controller.isRunning, false);
  assert.equal(stopAttempts, 1);
  assert.equal(controller.start(), false, 'must require successful stop/cleanup before retry');
  assert.equal(watcherCreations, 1, 'must not create a second watcher over a retained one');
  assert.equal(stopAttempts, 1);
  delete globalThis.hs;
});

test('Tailscale watcher keeps pending reconciliation when debounce timer cannot be stopped', () => {
  let callback;
  let debounceCreations = 0;
  let debounceStopAttempts = 0;
  const hs = {
    network: {
      configurationWatcher() {
        return {
          setKeys() {},
          setCallback(fn) { callback = fn; },
          start() {},
          stop() {},
        };
      },
    },
    timer: {
      doAfter(seconds) {
        if (seconds === 2) return { stop() {} };
        debounceCreations++;
        return { stop() {
          debounceStopAttempts++;
          if (debounceStopAttempts <= 2) throw new Error('simulated timer cleanup failure');
        } };
      },
    },
  };
  const controller = loadSystemWith(hs).createTailscaleDNSWatcher();
  assert.equal(controller.start(), true);
  assert.doesNotThrow(() => callback());
  assert.equal(debounceCreations, 1);
  assert.doesNotThrow(() => callback());
  assert.equal(debounceCreations, 1, 'must retain the pending timer instead of stacking another');
  assert.throws(() => controller.stop(), /simulated timer cleanup failure/);
  assert.equal(controller.isRunning, false);
  assert.equal(controller.stop(), false, 'second stop retries and completes partial cleanup');
  delete globalThis.hs;
});

test('Tailscale watcher ignores a delayed initial-sync callback after stop', () => {
  const timers = [];
  let shellCalls = 0;
  let taskCreates = 0;
  const hs = {
    network: {
      configurationWatcher() {
        return { setKeys() {}, setCallback() {}, start() {}, stop() {} };
      },
    },
    timer: {
      doAfter(seconds, fn) {
        const timer = { seconds, fn, stop() { this.stopped = true; } };
        timers.push(timer);
        return timer;
      },
    },
    task: {
      shell() { shellCalls++; return Promise.resolve({ exitCode: 0, stdout: '' }); },
      create() { taskCreates++; throw new Error('must not create task after stop'); },
    },
  };
  const controller = loadSystemWith(hs).createTailscaleDNSWatcher();
  assert.equal(controller.start(), true);
  const initialSync = timers.find(timer => timer.seconds === 2);
  assert.ok(initialSync);
  assert.equal(controller.stop(), true);

  initialSync.fn(); // Simulate a timer callback already queued when stop ran.
  assert.equal(shellCalls, 0);
  assert.equal(taskCreates, 0);
  assert.equal(controller.isRunning, false);
  delete globalThis.hs;
});

test('Tailscale watcher waits for a terminated task to exit before restart', async () => {
  const timers = [];
  let watcherCreations = 0;
  let taskCallback;
  let terminateCalls = 0;
  const task = {
    isRunning: true,
    start() {},
    terminate() { terminateCalls++; },
  };
  const hs = {
    network: {
      configurationWatcher() {
        watcherCreations++;
        return { setKeys() {}, setCallback() {}, start() {}, stop() {} };
      },
    },
    timer: {
      doAfter(seconds, fn) {
        const timer = { seconds, fn, stop() { this.stopped = true; } };
        timers.push(timer);
        return timer;
      },
    },
    task: {
      shell() { return Promise.resolve({ exitCode: 0, stdout: '(Connected) com.fortinet.forticlient' }); },
      create(_bin, _args, callback) { taskCallback = callback; return task; },
    },
  };
  const controller = loadSystemWith(hs).createTailscaleDNSWatcher();
  assert.equal(controller.start(), true);
  timers.find(timer => timer.seconds === 2).fn();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(typeof taskCallback, 'function', 'initial reconciliation should create the DNS task');

  assert.equal(controller.stop(), true);
  assert.equal(terminateCalls, 1);
  assert.equal(controller.start(), false, 'must not restart while the old task reports running');
  assert.equal(watcherCreations, 1);

  task.isRunning = false; // Simulate exit without a termination callback.
  assert.equal(controller.start(), true, 'restart is allowed after exit is confirmed');
  assert.equal(watcherCreations, 2);
  taskCallback(0, 'success'); // Late completion must be harmless after restart.
  assert.equal(controller.stop(), true);
  delete globalThis.hs;
});

test('one reconciliation creates one status-query task and one Tailscale set task', async () => {
  const timers = [];
  const createdTasks = [];
  const hs = {
    network: {
      configurationWatcher() {
        return { setKeys() {}, setCallback() {}, start() {}, stop() {} };
      },
    },
    timer: {
      doAfter(seconds, fn) {
        const timer = { seconds, fn, stop() { this.stopped = true; } };
        timers.push(timer);
        return timer;
      },
    },
    task: {
      create(path, args, callback) {
        const task = {
          isRunning: false,
          start() {
            this.isRunning = true;
            setImmediate(() => {
              this.isRunning = false;
              if (callback) callback(0, 'exit');
            });
          },
          terminate() { this.isRunning = false; },
        };
        createdTasks.push({ path, args });
        return task;
      },
      // Mirrors the installed Hs2 wrapper: shell() -> runAsync() -> create().
      shell(command) {
        return new Promise(resolve => {
          const task = hs.task.create('/bin/sh', ['-c', command], (exitCode, reason) => {
            resolve({ exitCode, stdout: '', reason });
          });
          task.start();
        });
      },
    },
  };
  const controller = loadSystemWith(hs).createTailscaleDNSWatcher();
  assert.equal(controller.start(), true);
  timers.find(timer => timer.seconds === 2).fn();
  await new Promise(resolve => setTimeout(resolve, 10));

  assert.equal(createdTasks.length, 2, 'the shell status query and DNS update each create one task');
  assert.deepEqual(createdTasks.filter(item => item.path === '/bin/sh').map(item => item.args), [
    ['-c', '/usr/sbin/scutil --nc list'],
  ]);
  assert.deepEqual(createdTasks.filter(item => item.path === '/usr/local/bin/tailscale').map(item => item.args), [
    ['set', '--accept-dns=true'],
  ]);
  assert.equal(controller.stop(), true);
  delete globalThis.hs;
});

test('Fortinet counts as connected only when its own scutil line says Connected', async () => {
  // Real `scutil --nc list` layout: one service per line, in no guaranteed order.
  const line = (state, type) => `* (${state})      0000-ID VPN (${type}) "name"   [VPN:${type}]`;
  const fortinet = 'com.fortinet.forticlient.macos.vpn';
  const tailscale = 'io.tailscale.ipn.macsys';
  const cases = [
    ['Fortinet down, connected Tailscale listed first', [line('Connected', tailscale), line('Disconnected', fortinet)], false],
    ['Fortinet down, connected Tailscale listed after', [line('Disconnected', fortinet), line('Connected', tailscale)], false],
    ['Fortinet up', [line('Connected', fortinet), line('Connected', tailscale)], true],
    ['Fortinet connecting', [line('Connecting', fortinet)], false],
    ['no services', [], false],
  ];
  for (const [name, lines, expected] of cases) {
    const system = loadSystemWith({
      task: { shell: () => Promise.resolve({ exitCode: 0, stdout: ['Available network connection services:', ...lines].join('\n') }) },
    });
    assert.equal(await system.isVPNConnected(), expected, name);
  }
});
