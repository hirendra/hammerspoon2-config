"use strict";

// Hyper+key app launchers. The lists live in config/user.js (`launchers`).
const M = {};
const { launchers } = require("../config/index.js");
M.primary = launchers.primary;
M.secondary = launchers.secondary;
M.reserved = launchers.reserved;
M.getByKey = key => M.primary.find(app => app.key === key);
M.buildGridRows = (apps, columns) => {
  if (!Number.isInteger(columns) || columns < 1) throw new RangeError("columns must be a positive integer");
  return require("./grid-cards.js").chunkRows(apps, columns);
};
M.buildGridActions = (apps, columns, descPrefix, gridCraft) => {
  const api = gridCraft || (typeof hs !== "undefined" && hs.spoons && hs.spoons.GridCraft);
  if (!api || !api.Action || typeof api.Action.new !== "function") throw new Error("GridCraft Action API unavailable; pass it explicitly");
  if (!Array.isArray(apps) || apps.some(app => !app || typeof app !== "object" ||
      typeof app.key !== "string" || !app.key ||
      (!app.empty && (typeof app.name !== "string" || !(typeof app.app === "string" && app.app || typeof app.id === "string" && app.id))))) {
    throw new TypeError("apps must contain keyed empty slots or named app records with an app/id target");
  }
  return M.buildGridRows(apps, columns).map(row => row.map(app => app.empty
    ? api.Action.new({ key: app.key, empty: true })
    : api.Action.new({ key: app.key, description: descPrefix ? `${descPrefix}${app.key.toUpperCase()}: ${app.name}` : app.name, application: app.app || app.id, applicationIsBundleID: !app.app && typeof app.id === "string" })));
};
module.exports = M;
