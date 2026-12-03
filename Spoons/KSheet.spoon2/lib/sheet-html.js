'use strict';

// Renders collected menu shortcuts as the KSheet page: the app name across the top,
// one block per menu flowing into columns, shortcut on the left and title on the
// right, as v1's sheet did. Clicking anywhere posts `close` to the `ksheet` handler.

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, ch => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

/**
 * @param {string} appName
 * @param {{menus: {title: string, items: {title: string, shortcut: string, enabled: boolean}[]}[], truncated: boolean}} data
 * @returns {string} A complete HTML document.
 */
function renderSheet(appName, { menus, truncated }) {
  const blocks = menus.map(menu => `
    <section>
      <h2>${escapeHTML(menu.title)}</h2>
      <ul>${menu.items.map(item => `
        <li class="${item.enabled ? '' : 'disabled'}"><kbd>${escapeHTML(item.shortcut)}</kbd><span>${escapeHTML(item.title)}</span></li>`).join('')}
      </ul>
    </section>`).join('');
  const body = menus.length ? `<main>${blocks}</main>` : '<p class="empty">This app has no menu shortcuts.</p>';
  const note = truncated ? ' · menus too large to read in full; some shortcuts are missing' : '';
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  :root { color-scheme: light dark; --bg: #f2f2f4; --fg: #1d1d1f; --muted: #6e6e73; --rule: #d2d2d7; --key: #0a58ca; }
  @media (prefers-color-scheme: dark) { :root { --bg: #1c1d22; --fg: #f5f5f7; --muted: #98989d; --rule: #3a3a40; --key: #8ab4ff; } }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { height: 100%; background: var(--bg); color: var(--fg); font: 13px -apple-system, system-ui, sans-serif; cursor: default; }
  body { display: flex; flex-direction: column; }
  header { padding: 18px 24px 12px; border-bottom: 1px solid var(--rule); font-size: 18px; font-weight: 600; }
  main { flex: 1; overflow: auto; padding: 16px 24px; columns: 260px; column-gap: 32px; }
  section { break-inside: avoid; margin-bottom: 18px; }
  h2 { font-size: 12px; text-transform: uppercase; letter-spacing: .04em; color: var(--muted); margin-bottom: 6px; }
  ul { list-style: none; }
  li { display: flex; gap: 12px; padding: 2px 0; }
  li.disabled { opacity: .45; }
  kbd { flex: 0 0 64px; text-align: right; font: 600 13px -apple-system, system-ui, sans-serif; color: var(--key); white-space: nowrap; }
  span { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .empty { flex: 1; padding: 40px 24px; color: var(--muted); }
  footer { padding: 8px 24px; border-top: 1px solid var(--rule); color: var(--muted); font-size: 11px; }
</style></head>
<body>
  <header>${escapeHTML(appName)}</header>
  ${body}
  <footer>Esc, Q, Alt+S or click to close${escapeHTML(note)}</footer>
  <script>
    document.addEventListener('click', () => {
      try { window.webkit.messageHandlers.ksheet.postMessage('close'); } catch (_) {}
    });
  </script>
</body></html>`;
}

module.exports = { renderSheet, escapeHTML };
