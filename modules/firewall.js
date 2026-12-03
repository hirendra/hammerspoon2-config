const hs = globalThis.hs;
const { refreshLocation } = require('./location.js');
const notify = require('./notify.js').notifier(hs);

// Application-firewall reconciliation, ported from v1 modules/firewall.lua and run on
// every Wi-Fi transition. Away from home/work the firewall is turned on and recorded
// as owned; back at home/work it is turned off only when Hammerspoon turned it on, so
// a firewall the user enabled is never touched. Changes go through the macOS admin
// password prompt, as in v1 (shown by /usr/bin/osascript; see setFirewallEnabled). Two additions over v1: an unreadable state changes
// nothing, and overlapping transitions queue so they cannot stack password prompts.
const FIREWALL = "/usr/libexec/ApplicationFirewall/socketfilterfw";
const FIREWALL_OWNED_KEY = "firewall.enabledByHammerspoon";
let firewallRun = Promise.resolve();
let firewallQueued = null;

function readFirewallEnabled() {
  // socketfilterfw exits non-zero when the firewall is off, so read stdout only.
  return Promise.resolve(hs.task.runAsync(FIREWALL, ["--getglobalstate"], {})).then(result => {
    const match = /State\s*=\s*([01])/.exec(String(result && result.stdout));
    if (!match) throw new Error(`unexpected output: ${String(result && result.stdout).trim()}`);
    return match[1] === "1";
  });
}

// The change runs through /usr/bin/osascript as a child process, not hs.osascript:
// Hammerspoon 2 runs hs.osascript in a helper that cannot show the admin password
// dialog, so "with administrator privileges" there fails at once with "The
// administrator user name or password was incorrect" (found 2026-12-02).
function setFirewallEnabled(enabled) {
  const script = `do shell script "${FIREWALL} --setglobalstate ${enabled ? "on" : "off"}" with administrator privileges`;
  return Promise.resolve(hs.task.runAsync("/usr/bin/osascript", ["-e", script], {})).then(result => {
    if (result && result.exitCode === 0) return true;
    const detail = String((result && (result.stderr || result.stdout)) || "").trim();
    // -128 is the Cancel button on the password dialog.
    notify(/\(-128\)/.test(detail) ? "Firewall unchanged: the password prompt was cancelled"
      : `Firewall change failed${detail ? `: ${detail}` : ""}`);
    return false;
  }, error => {
    notify(`Firewall change failed: ${String(error)}`);
    return false;
  });
}

function reconcileFirewallOnce() {
  const location = refreshLocation();
  const shouldProtect = location !== "home" && location !== "work";
  return readFirewallEnabled().then(enabled => {
    const owned = hs.userdefaults.get(FIREWALL_OWNED_KEY) === true;
    if (shouldProtect) {
      if (enabled) return location;
      return setFirewallEnabled(true).then(ok => {
        if (ok) {
          hs.userdefaults.set(FIREWALL_OWNED_KEY, true);
          notify("Firewall enabled outside home/work");
        }
        return location;
      });
    }
    if (!owned) return location;
    return (enabled ? setFirewallEnabled(false) : Promise.resolve(true)).then(ok => {
      if (!ok) return location;
      if (enabled) notify("Firewall disabled at home/work");
      hs.userdefaults.set(FIREWALL_OWNED_KEY, false);
      return location;
    });
  }, error => {
    notify(`Firewall unchanged: could not read the firewall state (${error.message || error})`);
    return location;
  });
}

/**
 * Passes run one at a time. Calls made while a pass is waiting to start share it;
 * a failed pass is logged and never blocks the next one.
 * @returns {Promise<string>} the location the pass acted on.
 */
function reconcileFirewall() {
  if (firewallQueued) return firewallQueued;
  const pass = firewallRun.then(() => {
    firewallQueued = null;
    return reconcileFirewallOnce();
  });
  firewallQueued = pass;
  firewallRun = pass.catch(error => { console.error(`[Firewall] reconciliation failed: ${String(error)}`); });
  return pass;
}

module.exports = { reconcileFirewall };
