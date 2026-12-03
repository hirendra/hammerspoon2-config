"use strict";

// GridCraft port for Hammerspoon 2. Importing this module only defines data/API.
// Constructing a root Grid installs its trigger; modal actions/canvas are created on start.
const DEFAULTS = { animationMs: 150, gridMaxWidth: 1024, gridMaxHeight: 768, displayScreen: "main", iconSize: 64 };

function Configuration() {
  this.animationMs = DEFAULTS.animationMs;
  this.gridMaxWidth = DEFAULTS.gridMaxWidth;
  this.gridMaxHeight = DEFAULTS.gridMaxHeight;
  this.displayScreen = DEFAULTS.displayScreen;
  this.iconSize = DEFAULTS.iconSize;
}
Configuration.new = () => new Configuration();
Configuration.prototype.animationSeconds = function () { return this.animationMs / 1000; };
Configuration.prototype.toJSON = function () {
  return JSON.stringify({ animationMs: this.animationMs, animationSeconds: this.animationSeconds(), gridMaxWidth: this.gridMaxWidth, gridMaxHeight: this.gridMaxHeight, displayScreen: this.displayScreen, iconSize: this.iconSize });
};
// Numeric settings that end up as canvas geometry. A non-finite value here reaches
// hs.canvas.create() and terminates the app with no catchable JavaScript error, so
// they are validated on the way in rather than trusted.
const POSITIVE_NUMERIC_KEYS = ["animationMs", "gridMaxWidth", "gridMaxHeight", "iconSize"];
Configuration.prototype.replace = function (next) {
  if (!next || typeof next !== "object" || Array.isArray(next)) {
    throw new TypeError("GridCraft Configuration.replace() needs an object");
  }
  // Validate everything before assigning anything, so a bad value cannot leave the
  // configuration half-updated.
  const pending = {};
  for (const key of ["animationMs", "gridMaxWidth", "gridMaxHeight", "displayScreen", "iconSize"]) {
    if (!Object.prototype.hasOwnProperty.call(next, key)) continue;
    const value = next[key];
    if (POSITIVE_NUMERIC_KEYS.includes(key)) {
      // animationMs may legitimately be 0 (no animation); the sizes may not.
      const minimum = key === "animationMs" ? 0 : 1;
      if (typeof value !== "number" || !Number.isFinite(value) || value < minimum) {
        throw new TypeError(`GridCraft ${key} must be a finite number >= ${minimum}`);
      }
    } else if (typeof value !== "string" || !value) {
      throw new TypeError("GridCraft displayScreen must be a non-empty string");
    }
    pending[key] = value;
  }
  Object.assign(this, pending);
  return this;
};

function applicationBundlePath(target) {
  const value = String(target || "");
  if (!value) return null;
  if (value.startsWith("/")) {
    try { return hs.fs.exists(value) ? value : null; } catch (_) { return null; }
  }
  const bundleName = /\.app$/i.test(value) ? value : `${value}.app`;
  if (bundleName.toLowerCase() === "finder.app") return "/System/Library/CoreServices/Finder.app";
  const home = hs.fs.homeDirectory();
  const directories = [
    "/Applications", "/Applications/Setapp", "/Applications/Utilities",
    "/System/Applications", "/System/Applications/Utilities", "/System/Library/CoreServices",
    `${home}/Applications`, `${home}/Applications/Chrome Apps.localized`
  ];
  for (const directory of directories) {
    const candidate = `${directory}/${bundleName}`;
    try { if (hs.fs.exists(candidate)) return candidate; } catch (_) { /* try the next known app directory */ }
  }
  const running = hs.application.matchingName(value.replace(/\.app$/i, ""));
  return running && running.bundlePath ? running.bundlePath : null;
}

function imageIcon(image, details) { return image ? Object.assign({ kind: "image", image }, details || {}) : null; }
const PHOSPHOR_ASSET_DIR = `${__dirname}/assets/phosphor`;
function phosphorAssetPath(name, weight) {
  const variant = String(weight || "regular");
  const iconName = String(name || "");
  const candidates = [iconName];
  if (variant !== "regular" && !iconName.endsWith(`-${variant}`)) candidates.push(`${iconName}-${variant}`);
  for (const candidate of candidates) {
    const path = `${PHOSPHOR_ASSET_DIR}/${variant}/${candidate}.svg`;
    try { if (hs.fs && typeof hs.fs.exists === "function" && hs.fs.exists(path)) return path; } catch (_) { /* try the next candidate */ }
  }
  return null;
}

// Original helper names retained. Hs2's Canvas accepts HSImage objects directly.
const Icon = {
  phosphor(name, weight) {
    const variant = weight || "regular";
    const path = phosphorAssetPath(name, variant);
    if (path && typeof HSImage !== "undefined" && typeof HSImage.fromPath === "function") {
      try {
        const image = HSImage.fromPath(path);
        if (image) return imageIcon(image, { source: path, phosphorName: name, phosphorWeight: variant });
      } catch (_) { /* preserve a visible textual fallback if native image loading fails */ }
    }
    return { kind: "phosphor", name, weight: variant, source: path || undefined };
  },
  fromMacIcon(path) {
    if (!path || typeof HSImage === "undefined" || typeof HSImage.iconForFile !== "function") return null;
    return imageIcon(HSImage.iconForFile(String(path)), { source: String(path) });
  },
  forApplication(target, isBundleID) {
    if (!target || typeof HSImage === "undefined") return null;
    const value = String(target);
    if (isBundleID === true && typeof HSImage.fromAppBundle === "function") {
      return imageIcon(HSImage.fromAppBundle(value, "questionmark.circle"), { source: value, bundleID: true });
    }
    const path = applicationBundlePath(value);
    const icon = path ? this.fromMacIcon(path) : null;
    return icon || imageIcon(HSImage.fromSymbol("questionmark.circle"), { source: value, fallback: true });
  },
  macFile(path) { return this.fromMacIcon(path); },
  // An image already in memory (an HSImage, such as one drawn on a canvas) used as the icon.
  fromImage(image) { return image ? imageIcon(image, { source: "image" }) : null; },
  fileContents(path, fileType) {
    if (!path) return null;
    const source = String(path);
    if (typeof HSImage !== "undefined" && typeof HSImage.fromPath === "function") {
      try {
        const image = HSImage.fromPath(source);
        if (image) return imageIcon(image, { source, fileType });
      } catch (_) { /* retain the path as a visible fallback label */ }
    }
    return { kind: "file", path: source, fileType };
  },
  empty() { return ""; }
};

function Action(arg) {
  arg = arg || {};
  this.mods = arg.mods || [];
  this.key = arg.key;
  this.handler = arg.handler || function () {};
  // A function description is a live label: it is re-read each time the grid is
  // drawn, and after every persistent/repeatable action (see Grid.refresh()).
  this.describe = typeof arg.description === "function" ? arg.description : null;
  this.description = this.describe ? "" : (arg.description || "");
  this.icon = arg.icon || (arg.application && Icon.forApplication(arg.application, arg.applicationIsBundleID === true)) || Icon.phosphor("app-window", "regular");
  this.classes = (arg.classes || []).slice();
  this.persistent = !!arg.persistent;
  this.repeatable = !!arg.repeatable;
  this.application = arg.application;
  this.file = arg.file;
  this.submenu = arg.submenu || null;
  if (!this.key) {
    this.classes.push("no-key"); this.handler = function () {}; this.icon = arg.icon || Icon.empty();
  } else if (arg.empty) {
    this.handler = function () {}; this.description = "No action"; this.icon = Icon.empty(); this.classes.push("empty");
  } else if (arg.application) {
    this.classes.push("application"); this.description = arg.description || arg.application;
    this.handler = () => {
      const value = String(arg.application);
      const isBundleID = arg.applicationIsBundleID === true;
      const displayName = value.split("/").pop().replace(/\.app$/i, "");
      const app = isBundleID ? hs.application.matchingBundleID(value) : hs.application.matchingName(displayName);
      if (app) app.activate(false);
      else if (isBundleID) hs.application.launchOrFocus(value);
      else hs.task.shell(`/usr/bin/open -a '${value.replace(/'/g, "'\\''")}'`);
    };
  } else if (arg.file) {
    this.classes.push("file"); this.description = arg.description || arg.file.split("/").pop();
    this.handler = () => hs.urlevent.openURL(hs.fs.urlFromPath(arg.file));
  } else if (arg.submenu) {
    this.classes.push("submenu");
    if (!(arg.submenu instanceof Grid)) this.submenu = Grid.new(null, null, arg.submenu, this.description);
  } else if (arg.handler) this.classes.push("custom-handler");
}
Action.new = arg => new Action(arg);

function Grid(mods, key, rows, title, config) {
  this.mods = mods || []; this.key = key; this.rows = rows || []; this.title = title || "GridCraft";
  this.config = config || Configuration.new(); this.canvas = null; this.destroyed = false;
  this.root = this; this.parent = null; this.rootTrigger = null; this._triggerEnabled = false;
  this._rootCloseBoundFor = null;
  this.modal = hs.hotkey.createModal([], "");
  this.activeChild = null; this._selectionTimer = null; this._highlightTimer = null; this._elementIndices = new Map(); this._rowsBound = false;
  this.modal.onEnter = () => this._open();
  this.modal.onExit = () => this._closeCanvas(this.destroyed);
  this.modal.bind([], "escape", () => this.stop());
  if (key) {
    this.rootTrigger = hs.hotkey.bind(this.mods, key, () => this.start());
    if (!this.rootTrigger) { this.modal.destroy(); throw new Error(`GridCraft could not bind trigger ${key}`); }
    this._triggerEnabled = true;
  }
  this.rows.forEach(row => row.forEach(action => {
    if (action && action.submenu) action.submenu._attachTo(this);
  }));
}
Grid.new = (mods, key, rows, title, config) => new Grid(mods, key, rows, title, config);
Grid.prototype.renderData = function () {
  const label = a => {
    if (!a.describe) return a.description;
    try { return String(a.describe()); } catch (e) { return `(${String(e && e.message || e)})`; }
  };
  return { title: this.title, rows: this.rows.map((row, r) => row.map((a, c) => ({ key: a.key, keyId: `${r + 1}x${c + 1}`, description: label(a), icon: a.icon, classes: a.classes.slice(), submenu: !!a.submenu }))) };
};
Grid.prototype._bindRows = function () {
  if (this._rowsBound) return this;
  this._rowsBound = true;
  this.rows.forEach((row, r) => row.forEach((action, c) => {
    if (!action || !action.key) return;
    action.keyId = `${r + 1}x${c + 1}`;
    const invoke = () => {
      this.indicateSelectedKey(action.keyId);
      if (action.submenu) {
        this._afterSelection(() => {
          const child = action.submenu;
          child._attachTo(this);
          this.activeChild = child;
          this._exitModal();
          child.start();
        });
        return;
      }
      this._afterSelection(() => {
        try { action.handler(); } catch (e) { if (hs.showError) hs.showError(String(e)); }
        if (!action.persistent && !action.repeatable) this.stop();
        else this.refresh();
      });
    };
    this.modal.bind(action.mods, action.key, invoke, null, action.repeatable ? invoke : null);
  }));
};
Grid.prototype._open = function () {
  const screen = this._screen();
  const frame = screen && screen.frame;
  if (!frame) throw new Error("GridCraft could not determine a display frame");
  // Validate every component, not just the frame's existence. A screen caught mid
  // reconfiguration (wake, display hotplug) can report a frame object whose
  // dimensions are missing or non-finite; Math.min() then yields NaN, and
  // hs.canvas.create({w: NaN}) terminates the app outright with no JavaScript error
  // to catch. Note the clamping in _elements() below cannot save us either --
  // Math.max(0, NaN) is NaN, so bad input has to be stopped here.
  if (![frame.x, frame.y, frame.w, frame.h].every(Number.isFinite) || frame.w <= 0 || frame.h <= 0) {
    throw new Error(`GridCraft display frame is unusable: ${JSON.stringify({ x: frame.x, y: frame.y, w: frame.w, h: frame.h })}`);
  }
  const w = Math.min(this.config.gridMaxWidth, frame.w), h = Math.min(this.config.gridMaxHeight, frame.h);
  // Belt and braces: gridMaxWidth/gridMaxHeight are validated by
  // Configuration.replace(), but callers can also assign them directly (as
  // grids/apps-launchers.js does), which bypasses that check.
  if (![w, h].every(Number.isFinite) || w <= 0 || h <= 0) {
    throw new Error(`GridCraft grid size is unusable: ${JSON.stringify({ w, h, gridMaxWidth: this.config.gridMaxWidth, gridMaxHeight: this.config.gridMaxHeight })}`);
  }
  this._canvasSize = { w, h };
  this.canvas = hs.canvas.create({ x: frame.x + (frame.w-w)/2, y: frame.y + (frame.h-h)/2, w, h });
  this.canvas.appendElements(this._elements(w, h)); this.canvas.show();
};
// Redraws the open grid in place, re-reading live (function) descriptions. A grid
// with only static labels has nothing to redraw, so this is then a no-op.
Grid.prototype.refresh = function () {
  if (!this.canvas || !this._canvasSize) return this;
  if (!this.rows.some(row => row.some(a => a && a.describe))) return this;
  this.canvas.replaceElements(this._elements(this._canvasSize.w, this._canvasSize.h));
  return this;
};
Grid.prototype._screen = function () {
  if (this.config.displayScreen === "primary") return hs.screen.primary() || hs.screen.main();
  if (this.config.displayScreen === "mouse") {
    // The screen under the pointer; falls through to the focused-window screen
    // when the lookup is missing (older builds) or reports nothing.
    let pointer = null;
    try {
      pointer = hs.mouse && typeof hs.mouse.getCurrentScreen === "function" ? hs.mouse.getCurrentScreen() : null;
    } catch (_) {
      pointer = null;
    }
    if (pointer) return pointer;
  }
  return hs.screen.main() || hs.screen.primary();
};
Grid.prototype._elements = function (w, h) {
  const data = this.renderData(), rows = data.rows.length || 1, cols = Math.max(1, ...data.rows.map(r => r.length));
  this._elementIndices.clear();
  const pad = 16, titleH = 42, contentW = Math.max(0, w - 2 * pad), contentH = Math.max(0, h - titleH - 2 * pad);
  const cw = contentW / cols, ch = contentH / rows;
  const out = [{ type: "rectangle", action: "fill", fillColor: { red: .08, green: .09, blue: .12, alpha: .94 } },
    { type: "text", text: this.title, frame: { x: Math.min(pad, w), y: Math.min(pad, h), w: Math.max(0, Math.min(w - 2 * pad, w)), h: Math.max(0, Math.min(titleH, h - Math.min(pad, h))) }, textColor: { red: 1, green: 1, blue: 1, alpha: 1 }, textSize: 22, textAlignment: "center" }];
  data.rows.forEach((row, r) => row.forEach((item, c) => {
    const x=pad+c*cw, y=pad+titleH+r*ch;
    const cellX = Math.min(w, Math.max(0, x)), cellY = Math.min(h, Math.max(0, y));
    const cellW = Math.max(0, Math.min(cw, w-cellX)), cellH = Math.max(0, Math.min(ch, h-cellY));
    const inset = Math.min(5, cellW, cellH);
    const card = { x: cellX, y: cellY, w: Math.max(0, cellW-inset), h: Math.max(0, cellH-inset) };
    this._elementIndices.set(item.keyId, out.length);
    out.push({ type: "rectangle", action: "strokeAndFill", frame: card, roundedRectRadii: 8, fillColor: { red: .16, green: .18, blue: .23, alpha: 1 }, strokeColor: { red: .45, green: .48, blue: .55, alpha: 1 }, strokeWidth: 1 });
    const hasImage = !!(item.icon && item.icon.kind === "image" && item.icon.image);
    const configuredIconSize = Number(this.config.iconSize);
    const requestedIconSize = Number.isFinite(configuredIconSize) && configuredIconSize > 0 ? configuredIconSize : DEFAULTS.iconSize;
    // Preserve normal 64px sizing; omit images where a useful icon and label cannot fit.
    const availableIconW = Math.max(0, card.w - 16), availableIconH = Math.max(0, card.h - 38);
    const iconSize = Math.min(requestedIconSize, availableIconW, availableIconH);
    const drawImage = hasImage && iconSize >= 24;
    if (drawImage) out.push({ type: "image", image: item.icon.image, frame: { x: card.x + (card.w-iconSize)/2, y: card.y + 8, w: iconSize, h: iconSize }, imageScaling: "scaleProportionally", imageAlignment: "center" });
    const iconLabel = !hasImage && item.icon && (item.icon.name || item.icon.path) ? ` · ${item.icon.name || item.icon.path.split("/").pop().replace(/\\.app$/i, "")}` : "";
    // keyPosition "bottom" draws the key as a badge along the card's bottom edge, apart
    // from the description; the default runs it inline, before the description.
    const keyBadge = this.config.keyPosition === "bottom" && item.key ? { w: Math.min(30, card.w), h: Math.min(24, card.h) } : null;
    // A card without a key has nothing to pad the label for, so it is not shifted off centre.
    const text = keyBadge || !item.key ? `${item.description || ""}${iconLabel}` : `${item.key}   ${item.description || ""}${iconLabel}`;
    const textX = card.x + Math.min(8, card.w), textY = drawImage ? card.y + iconSize + 14 : card.y + Math.min(8, card.h);
    const textW = Math.max(0, card.x + card.w - textX - Math.min(8, card.w));
    const textH = Math.max(0, card.y + card.h - textY - Math.min(8, card.h) - (keyBadge ? keyBadge.h + 6 : 0));
    if (textW > 0 && textH > 0) out.push({ type: "text", text, frame: { x:textX, y:textY, w:textW, h:textH }, textColor: { red: 1, green: 1, blue: 1, alpha: 1 }, textSize: 15, textAlignment: "center" });
    if (keyBadge && keyBadge.w > 0 && keyBadge.h > 0) {
      const badge = { x: card.x + (card.w - keyBadge.w) / 2, y: card.y + card.h - keyBadge.h - Math.min(6, card.h), w: keyBadge.w, h: keyBadge.h };
      out.push({ type: "rectangle", action: "fill", frame: badge, roundedRectRadii: 5, fillColor: { red: .32, green: .36, blue: .45, alpha: 1 } });
      out.push({ type: "text", text: String(item.key), frame: { x: badge.x, y: badge.y + 2, w: badge.w, h: badge.h - 2 }, textColor: { red: 1, green: .85, blue: .4, alpha: 1 }, textSize: 15, textAlignment: "center" });
    }
  })); return out;
};
Grid.prototype._attachTo = function (parent) {
  if (!parent || parent === this) return this;
  if (this.modal.isActive) throw new Error("Cannot attach an active GridCraft submenu");
  const root = parent.root || parent;
  if (this._rootCloseBoundFor && this._rootCloseBoundFor !== root) {
    throw new Error("Cannot reparent a GridCraft submenu after it has been started");
  }
  this.parent = parent;
  this.root = root;
  this.config = parent.config;
  if (this.rootTrigger && this.root !== this) {
    this.rootTrigger.destroy();
    this.rootTrigger = null;
    this._triggerEnabled = false;
  }
  this.rows.forEach(row => row.forEach(action => {
    if (action && action.submenu) action.submenu._attachTo(this);
  }));
  return this;
};
Grid.prototype._bindRootCloseKey = function () {
  const root = this.root || this;
  if (!root.key || this._rootCloseBoundFor === root) return;
  if (this._rootCloseBoundFor) throw new Error("GridCraft modal already has a different root close binding");
  // The root trigger is disabled while a grid/modal is active, so this modal binding
  // is the only handler for the close key and cannot reopen the root grid.
  this.modal.bind(root.mods, root.key, () => this.stop());
  this._rootCloseBoundFor = root;
};
Grid.prototype._hasActiveDescendant = function () {
  if (!this.activeChild) return false;
  if (this.activeChild.modal.isActive) return true;
  const descendantActive = this.activeChild._hasActiveDescendant();
  if (!descendantActive) this.activeChild = null;
  return descendantActive;
};
Grid.prototype._maybeEnableRootTrigger = function () {
  const root = this.root || this;
  if (root.destroyed || !root.rootTrigger || root._triggerEnabled || root.modal.isActive) return;
  if (root._hasActiveDescendant()) return;
  if (root.rootTrigger.enable()) root._triggerEnabled = true;
  else console.warn("GridCraft: root trigger could not be re-enabled");
};
// The root of the grid tree that is open, if any. Every grid binds Escape and plain
// keys in its modal, so a second grid opened over the first would ask macOS for keys
// the first still holds ("Failed to register hotkey (error -9878)"). Opening a grid
// therefore closes whichever other grid tree is open first.
let openRoot = null;
Grid.prototype.start = function () {
  if (this.destroyed) throw new Error("Grid is destroyed");
  const root = this.root || this;
  if (openRoot && openRoot !== root && !openRoot.destroyed &&
      (openRoot.modal.isActive || openRoot._hasActiveDescendant())) {
    openRoot.stop();
  }
  openRoot = root;
  if (this.root === this && this.rootTrigger && this._triggerEnabled) { this.rootTrigger.disable(); this._triggerEnabled = false; }
  this._bindRootCloseKey();
  this._bindRows();
  this.modal.enter();
  return this;
};
Grid.prototype._exitModal = function () {
  if (this._selectionTimer) { this._selectionTimer.stop(); this._selectionTimer = null; }
  this.modal.exit();
};
Grid.prototype._closeCanvas = function (immediate) {
  if (!this.canvas) return;
  const canvas = this.canvas; this.canvas = null;
  const dispose = () => { canvas.hide(); canvas.destroy(); };
  if (!immediate && this.config.animationMs > 0) hs.timer.doAfter(this.config.animationSeconds(), dispose);
  else { canvas.hide(); canvas.destroy(); }
};
Grid.prototype._afterSelection = function (callback) {
  if (this._selectionTimer) this._selectionTimer.stop();
  if (this.config.animationMs > 0) this._selectionTimer = hs.timer.doAfter(this.config.animationSeconds(), () => { this._selectionTimer = null; callback(); });
  else callback();
};
Grid.prototype.stop = function (selectedKeyId) {
  if (selectedKeyId) this.indicateSelectedKey(selectedKeyId);
  if (this.activeChild) { const child = this.activeChild; child.stop(); this.activeChild = null; }
  this._exitModal();
  if (this.parent && this.parent.activeChild === this) this.parent.activeChild = null;
  this._maybeEnableRootTrigger();
  return this;
};
Grid.prototype.indicateSelectedKey = function (keyId) {
  if (!keyId || !this.canvas) return;
  const found = this.rows.flat().find(a => a && a.keyId === keyId); if (!found) return;
  const idx = this._elementIndices.get(keyId);
  if (idx === undefined) return;
  this.canvas.setElementAttribute(idx, "fillColor", { red:.35, green:.45, blue:.72, alpha:1 });
  if (this._highlightTimer) { this._highlightTimer.stop(); this._highlightTimer = null; }
  const reset = () => { this._highlightTimer = null; if (this.canvas) this.canvas.setElementAttribute(idx, "fillColor", { red:.16, green:.18, blue:.23, alpha:1 }); };
  if (this.config.animationMs > 0) this._highlightTimer = hs.timer.doAfter(this.config.animationSeconds(), reset); else reset();
};
Grid.prototype.setConfiguration = function (config) {
  if (config instanceof Configuration) this.config = config;
  else if (config) this.config.replace(config);
  this.rows.forEach(row => row.forEach(action => { if (action && action.submenu) action.submenu.setConfiguration(this.config); }));
  return this;
};
Grid.prototype.destroy = function () {
  if (this.destroyed) return this;
  this.destroyed = true;
  if (this._selectionTimer) { this._selectionTimer.stop(); this._selectionTimer = null; }
  if (this._highlightTimer) { this._highlightTimer.stop(); this._highlightTimer = null; }
  if (this.activeChild) { const child = this.activeChild; this.activeChild = null; child.destroy(); }
  this.modal.exit(); this.modal.destroy();
  this._closeCanvas(true);
  if (this.root === this && this.rootTrigger) { this.rootTrigger.destroy(); this.rootTrigger = null; this._triggerEnabled = false; }
  if (this.parent && this.parent.activeChild === this) this.parent.activeChild = null;
  if (this.root !== this) this._maybeEnableRootTrigger();
  return this;
};

module.exports = { name: "GridCraft", Grid, Action, Configuration, Icon };
