'use strict';

// One way to tell the user something: a macOS notification, or a console warning
// when notifications are unavailable or fail. Never throws, so a notification can't
// break the action that sent it.
//
//   const notify = notifier(hs, 'Thaw', 'Thaw grid');
//   notify('Thaw is not running');   // notification titled "Thaw"
//                                    // or: [Thaw grid] Thaw is not running
function notifier(hs, title = 'Hammerspoon', tag = title) {
  return message => {
    const text = String(message);
    try {
      if (hs && hs.notify && typeof hs.notify.show === 'function') {
        hs.notify.show(title, text);
        return;
      }
    } catch (error) {
      console.warn(`[${tag}] Notification failed: ${String(error)}; ${text}`);
      return;
    }
    console.warn(`[${tag}] ${text}`);
  };
}

module.exports = { notifier };
