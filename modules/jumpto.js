// Jump To: the `jumpto` URL handler and the targets behind the Hyper+J grid
// (Safari tabs, Chrome tabs, websites, Bunch). Port of v1's
// modules/jumpto_handler.lua. Importing is inert; bindURL() registers the
// `hammerspoon2://jumpto?target=<name>` handler.

const hs = globalThis.hs;
const M = {};
const notify = require("./notify.js").notifier(hs);

// The Jump To list lives in config/user.js (`jumpTo`). Each entry becomes one of
// the lookups below: a Safari tab number, or a [kind, args] spec for a web page,
// a Bunch or a Chrome tab.
const entries = require("../config/index.js").jumpTo.filter(entry => !entry.empty);
const targets = entries.map(entry => entry.target);
// What an entry can open, for the error message when it opens nothing.
const OPENS = ["safariTab", "chromeTab", "url", "bunch"];
const safariTabs = Object.fromEntries(entries
  .filter(entry => Number.isInteger(entry.safariTab)).map(entry => [entry.target, entry.safariTab]));
const jumpSpecs = Object.fromEntries(entries.flatMap(entry => {
  if (typeof entry.url === "string") return [[entry.target, ["website", [entry.url, entry.name]]]];
  if (typeof entry.bunch === "string") return [[entry.target, ["bunchOpen", [entry.bunch]]]];
  if (typeof entry.chromeTab === "string") return [[entry.target, ["chromeTab", [entry.chromeTab, entry.fallbackUrl]]]];
  return [];
}));
M.listTargets = () => [...targets].sort();

function appleScriptString(value) {
  return `"${String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

// Switches Chrome to its first tab whose web address contains `text` (case
// ignored) and returns that tab's title, or "" when no tab matches. Chrome is
// never launched: when it is not running the answer is "".
function chromeTabScript(text) {
  return `set needle to ${appleScriptString(text)}
tell application "System Events" to set isUp to (exists process "Google Chrome")
if not isUp then return ""
tell application "Google Chrome"
repeat with w in windows
set i to 0
repeat with t in tabs of w
set i to i + 1
if (URL of t) contains needle then
set active tab index of w to i
set index of w to 1
activate
return title of t
end if
end repeat
end repeat
end tell
return ""`;
}

// AppleScript's window order does not always reach the front across Spaces or
// several Chrome windows, so the window now showing `title` is also focused.
// Chrome's window title is the tab's, followed by " - Google Chrome" and the profile.
function focusChromeWindow(title) {
  try {
    const app = hs.application && typeof hs.application.matchingBundleID === "function"
      ? hs.application.matchingBundleID("com.google.Chrome") : null;
    const win = app && (app.allWindows || []).find(w => w && typeof w.title === "string" &&
      (w.title === title || w.title.startsWith(`${title} - Google Chrome`)));
    if (win && typeof win.focus === "function") win.focus();
  } catch (error) {
    console.warn(`[Jump To] could not focus the Chrome window: ${String(error)}`);
  }
}

// The Chrome tab whose address contains `text`; else `fallbackUrl`, if given.
function jumpToChromeTab(text, fallbackUrl) {
  const fallback = reason => {
    if (!fallbackUrl) {
      notify(`No Chrome tab at ${text}${reason ? ` (${reason})` : ""}`);
      return false;
    }
    const ok = hs.urlevent.openURL(fallbackUrl);
    if (!ok) notify(`Failed to open: ${fallbackUrl}`);
    return ok;
  };
  return Promise.resolve(hs.osascript.applescript(chromeTabScript(text))).then(result => {
    if (!result || !result.success) return fallback("Chrome did not answer");
    const title = typeof result.result === "string" ? result.result : "";
    if (!title) return fallback();
    focusChromeWindow(title);
    return true;
  }).catch(error => fallback(String(error)));
}

M.jumpTo = (target, integrations = {}) => {
  if (!target) {
    notify("⚠️ Jump To: no target specified");
    return false;
  }
  if (!targets.includes(target)) {
    notify(`⚠️ Jump To: unknown target '${target}'`);
    return false;
  }
  if (
    !integrations ||
    typeof integrations !== "object" ||
    Array.isArray(integrations)
  ) {
    notify("Jump To integrations must be an object");
    return false;
  }
  if (Object.prototype.hasOwnProperty.call(safariTabs, target)) {
    if (typeof integrations.safariTab === "function")
      return integrations.safariTab(safariTabs[target], target);
    const tab = safariTabs[target];
    const script = `tell application "Safari"\nactivate\nset current tab of front window to tab ${tab} of front window\nend tell`;
    return hs.osascript
      .applescript(script)
      .then((result) => {
        if (!result || !result.success)
          notify(`Could not switch to Safari tab ${tab}`);
        return !!(result && result.success);
      })
      .catch((error) => {
        notify(`Could not switch to Safari tab ${tab}: ${String(error)}`);
        return false;
      });
  }
  const spec = jumpSpecs[target];
  if (!spec) {
    notify(`⚠️ Jump To: '${target}' has nothing to open (needs ${OPENS.slice(0, -1).join(", ")} or ${OPENS.at(-1)})`);
    return false;
  }
  const [kind, args] = spec;
  const adapter = integrations[kind];
  if (typeof adapter === "function") {
    try {
      return adapter(...args);
    } catch (error) {
      console.error("Jump To integration failed:", error);
      return false;
    }
  }
  if (kind === "website") {
    const ok = hs.urlevent.openURL(args[0]);
    if (!ok) notify(`Failed to open: ${args[1] || args[0]}`);
    return ok;
  }
  if (kind === "bunchOpen") {
    const bunchURL = `x-bunch://open?bunch=${encodeURIComponent(args[0])}`;
    const ok = hs.urlevent.openURL(bunchURL);
    if (!ok) notify(`Failed to open Bunch: ${args[0]}`);
    return ok;
  }
  if (kind === "chromeTab") return jumpToChromeTab(...args);
  return false;
};

M.bindURL = ({ integrations = {} } = {}) => {
  if (!hs.urlevent || typeof hs.urlevent.bind !== "function")
    throw new Error("hs.urlevent.bind is required");
  hs.urlevent.bind("jumpto", (_eventName, params) =>
    M.jumpTo(params && params.target, integrations),
  );
};

module.exports = M;
