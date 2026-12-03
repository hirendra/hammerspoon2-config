function notifyConfigReloaded(hs, logger = console) {
  const warn = logger && typeof logger.warn === 'function'
    ? logger.warn.bind(logger)
    : () => {};

  if (!hs || !hs.permissions || typeof hs.permissions.requestNotifications !== 'function' ||
      !hs.notify || typeof hs.notify.show !== 'function') {
    warn('[Reload Notice] Hammerspoon 2 notification APIs are unavailable');
    return Promise.resolve(false);
  }

  let permissionRequest;
  try {
    permissionRequest = hs.permissions.requestNotifications();
  } catch (error) {
    warn(`[Reload Notice] Could not request notification permission: ${String(error)}`);
    return Promise.resolve(false);
  }

  if (!permissionRequest || typeof permissionRequest.then !== 'function') {
    warn('[Reload Notice] Notification permission request did not return a promise');
    return Promise.resolve(false);
  }

  return Promise.resolve(permissionRequest).then(granted => {
    if (!granted) {
      warn('[Reload Notice] Notification permission was denied; reload notice not shown');
      return false;
    }
    try {
      hs.notify.show('Hammerspoon 2', 'Configuration reloaded and ready.');
      return true;
    } catch (error) {
      warn(`[Reload Notice] Could not show reload notification: ${String(error)}`);
      return false;
    }
  }).catch(error => {
    warn(`[Reload Notice] Notification permission request failed: ${String(error)}`);
    return false;
  });
}

module.exports = { notifyConfigReloaded };
