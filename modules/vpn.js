// The Fortinet VPN: whether it is connected, a connect/disconnect toggle (Keyboard
// Maestro macros from config/user.js), and the watcher that makes Tailscale DNS
// follow it. Importing is inert; the watcher runs only after start().
const hs = globalThis.hs;
const settings = require('../config/index.js');
const notify = require('./notify.js').notifier(hs);

const config = {
  connectURL: settings.keyboardMaestro.vpn_connect,
  disconnectURL: settings.keyboardMaestro.vpn_disconnect,
  tailscaleBin: settings.tools.tailscale,
};

function isVPNConnected() {
  if (!hs.task || typeof hs.task.shell !== "function") {
    return Promise.reject(new Error("Hammerspoon 2 asynchronous task API is unavailable"));
  }
  return hs.task.shell("/usr/sbin/scutil --nc list", {}).then(result => {
    if (!result || result.exitCode !== 0) throw new Error("scutil VPN status query failed");
    // One service per line, in no guaranteed order. Match state and type on the
    // same line: a cross-line match would take the always-connected Tailscale
    // service's "(Connected)" for Fortinet whenever Tailscale is listed first.
    return String(result.stdout || "").split("\n")
      .some(line => /\(Connected\)/.test(line) && /com\.fortinet\.forticlient/.test(line));
  });
}
function vpnToggle() {
  return isVPNConnected().then(connected => {
    const url = connected ? config.disconnectURL : config.connectURL;
    if (!url) { notify("Configure VPN URLs to enable VPN control"); return false; }
    return hs.urlevent.openURL(url);
  }).catch(error => {
    notify(`VPN status query failed: ${String(error)}`);
    return false;
  });
}
function createTailscaleDNSWatcher() {
  if (!hs || !hs.network || typeof hs.network.configurationWatcher !== "function" ||
      !hs.timer || typeof hs.timer.doAfter !== "function") {
    throw new Error("Hammerspoon 2 network configuration watcher and timer APIs are required");
  }
  let running = false;
  let generation = 0;
  let watcher = null;
  let debounceTimer = null;
  let initialTimer = null;
  let lastConnected = null;
  let reconciling = false;
  let activeTask = null;
  let settleActiveTask = null;
  let queuedReconcile = false;
  let queuedAnnounce = false;

  const taskExplicitlyExited = (task) => {
    try { return task.isRunning === false; }
    catch (_) { return false; }
  };

  const scheduleReconcile = (announce, expectedGeneration) => {
    if (!running || expectedGeneration !== generation) return false;
    if (debounceTimer) {
      try {
        debounceTimer.stop();
        debounceTimer = null;
      } catch (error) {
        console.warn("[Tailscale DNS] existing debounce timer could not be stopped; keeping its pending reconciliation");
        return false;
      }
    }
    try {
      const timer = hs.timer.doAfter(0.5, () => {
        if (expectedGeneration !== generation || !running) return;
        debounceTimer = null;
        reconcile(announce, expectedGeneration);
      });
      if (!timer) throw new Error("Debounce timer API did not create a timer");
      debounceTimer = timer;
      return true;
    } catch (error) {
      console.warn("[Tailscale DNS] debounce timer could not be scheduled");
      return false;
    }
  };

  const reconcile = (announce, expectedGeneration) => {
    if (!running || expectedGeneration !== generation) return Promise.resolve(false);
    if (reconciling) {
      queuedReconcile = true;
      queuedAnnounce = queuedAnnounce || announce;
      return Promise.resolve(false);
    }
    reconciling = true;
    return Promise.resolve().then(() => isVPNConnected()).then(connected => {
      if (!running || expectedGeneration !== generation || connected === lastConnected) return false;
      if (!hs.task || typeof hs.task.create !== "function") {
        throw new Error("Hammerspoon 2 asynchronous task API is unavailable");
      }
      const acceptDNS = !connected;
      const expectedTaskGeneration = expectedGeneration;
      const commandPromise = new Promise((resolve, reject) => {
        let settled = false;
        const settle = (error, result) => {
          if (settled) return;
          settled = true;
          if (activeTask === task) {
            activeTask = null;
            settleActiveTask = null;
          }
          if (error) reject(error); else resolve(result);
        };
        let task;
        try {
          task = hs.task.create(config.tailscaleBin,
            ["set", `--accept-dns=${acceptDNS}`],
            (exitCode, reason) => {
              if (expectedTaskGeneration !== generation || !running) {
                settle(null, false);
              } else if (exitCode !== 0) {
                settle(new Error(`Tailscale DNS command failed (${reason || exitCode})`));
              } else settle(null, true);
            }, null, null);
          if (!task) throw new Error("Tailscale task API did not create a task");
          activeTask = task;
          settleActiveTask = settle;
          task.start();
        } catch (error) {
          if (activeTask === task) activeTask = null;
          settle(error);
        }
      });
      return commandPromise.then(success => {
        if (success && running && expectedGeneration === generation) {
          lastConnected = connected;
          if (announce) {
            try { notify(`Tailscale DNS ${acceptDNS ? "enabled" : "disabled"}`); }
            catch (_) { /* notification failure must not affect DNS reconciliation */ }
          }
        }
        return success;
      });
    }).catch(error => {
      if (running && expectedGeneration === generation) {
        console.warn(`[Tailscale DNS] reconciliation failed: ${String(error)}`);
      }
      return false;
    }).finally(() => {
      reconciling = false;
      if (running && queuedReconcile) {
        const announceNext = queuedAnnounce;
        queuedReconcile = false;
        queuedAnnounce = false;
        scheduleReconcile(announceNext, generation);
      } else {
        queuedReconcile = false;
        queuedAnnounce = false;
      }
    });
  };

  return {
    start() {
      if (running) return false;
      // A failed prior start/stop may have left a native watcher or timer alive.
      // Refuse to stack a second set of callbacks until explicit cleanup succeeds.
      if (watcher || debounceTimer || initialTimer) return false;
      if (activeTask && !taskExplicitlyExited(activeTask)) return false;
      if (activeTask) {
        const settleExitedTask = settleActiveTask;
        if (settleExitedTask) settleExitedTask(null, false);
        else activeTask = null;
      }
      let candidate;
      try {
        candidate = hs.network.configurationWatcher();
        if (!candidate) throw new Error("Network configuration watcher API did not create a watcher");
        candidate.setKeys(["State:/Network/Global/IPv4"], false);
        const startGeneration = ++generation;
        candidate.setCallback(() => scheduleReconcile(true, startGeneration));
        running = true;
        lastConnected = null;
        candidate.start();
        watcher = candidate;
        const timer = hs.timer.doAfter(2, () => {
          if (!running || startGeneration !== generation) return;
          initialTimer = null;
          reconcile(false, startGeneration);
        });
        if (!timer) throw new Error("Initial sync timer API did not create a timer");
        initialTimer = timer;
      } catch (error) {
        running = false;
        generation++;
        queuedReconcile = false;
        queuedAnnounce = false;
        let cleanupFailed = false;
        if (debounceTimer) {
          try { debounceTimer.stop(); debounceTimer = null; }
          catch (_) { cleanupFailed = true; }
        }
        if (initialTimer) {
          try { initialTimer.stop(); initialTimer = null; }
          catch (_) { cleanupFailed = true; }
        }
        const failedStartWatcher = watcher || candidate;
        if (failedStartWatcher) {
          try {
            failedStartWatcher.stop();
            if (watcher === failedStartWatcher) watcher = null;
          } catch (_) {
            watcher = failedStartWatcher;
            cleanupFailed = true;
          }
        }
        if (cleanupFailed) console.warn("[Tailscale DNS] cleanup after start failure is incomplete; call stop() again before restarting");
        throw error;
      }
      return true;
    },
    stop() {
      if (!running && !watcher && !debounceTimer && !initialTimer && !activeTask) return false;
      const wasRunning = running;
      // Invalidate delayed VPN queries before stopping timers/watchers.
      // SIGTERM is requested for an in-flight Tailscale task; a DNS change
      // already completed by the external CLI cannot be rolled back here.
      running = false;
      generation++;
      queuedReconcile = false;
      queuedAnnounce = false;
      let firstError = null;
      for (const key of ["debounceTimer", "initialTimer"]) {
        const timer = key === "debounceTimer" ? debounceTimer : initialTimer;
        if (timer) {
          try {
            timer.stop();
            if (key === "debounceTimer") debounceTimer = null;
            else initialTimer = null;
          } catch (error) { if (!firstError) firstError = error; }
        }
      }
      if (watcher) {
        try { watcher.stop(); watcher = null; }
        catch (error) { if (!firstError) firstError = error; }
      }
      if (activeTask) {
        try {
          if (!taskExplicitlyExited(activeTask)) {
            if (typeof activeTask.terminate === "function") activeTask.terminate();
          } else {
            const settleExitedTask = settleActiveTask;
            if (settleExitedTask) settleExitedTask(null, false);
            else activeTask = null;
          }
        }
        catch (error) { if (!firstError) firstError = error; }
      }
      if (firstError) throw firstError;
      return wasRunning;
    },
    get isRunning() { return running; },
  };
}

module.exports = { config, isVPNConnected, vpnToggle, createTailscaleDNSWatcher };
