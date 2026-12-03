'use strict';

// Super+A actions for Spark Mail: d (DEVONthink), t (Things), r (Receipts).
//
// Spark is an Electron app with no AppleScript dictionary, so the selected email
// is captured through Spark's Copy Deep Link shortcut and the `spark` CLI:
//   ⌘L   Copy Deep Link            -> https://sparkmailapp.com/dpl/… or readdle-spark://…
//   spark thread <link> --json     -> subject, ISO dates, bodies, attachments
// The user's clipboard is saved first and restored afterwards. ⌘L needs keyboard
// focus in Spark's message list or the open message (not search or the sidebar).
//
// The CLI's `body` is already Markdown (links kept, images dropped), identical to
// Spark's context-menu "Copy as Markdown", which has no working keyboard shortcut.
// threadMarkdown() rebuilds that copy's layout from the JSON.
//
// Importing this module is inert. Call create({hs}) and use the returned actions.

const SPARK_CLI = '/usr/local/bin/spark';
const DEVONTHINK_ID = 'DNtp';
const RECEIPTS_ID = 'de.holtwick.mac.receipts-setapp';
const COPY_TIMEOUT_MS = 1000;
const POLL_MS = 50;
const THINGS_NOTES_LIMIT = 4000;
const LINK_PATTERN = /^(https:\/\/sparkmailapp\.com\/dpl\/|readdle-spark:\/\/)\S+$/;

// DEVONthink import, matching the MailMate dtpro bundle. Values arrive as argv so
// subjects with quotes or backslashes need no AppleScript escaping.
const DEVONTHINK_SCRIPT = [
  'on run argv',
  '  set filePath to item 1 of argv',
  '  set recordName to item 2 of argv',
  '  set recordURL to item 3 of argv',
  '  set ageSeconds to (item 4 of argv) as number',
  '  tell application id "DNtp"',
  '    set theRecord to import filePath from "Spark Mail" name recordName',
  '    if theRecord is missing value then error "DEVONthink did not import the message"',
  '    set URL of theRecord to recordURL',
  '    if ageSeconds ≥ 0 then',
  '      set messageDate to (current date) - ageSeconds',
  '      set creation date of theRecord to messageDate',
  '      set modification date of theRecord to messageDate',
  '    end if',
  '  end tell',
  'end run',
].join('\n');

function create(options = {}) {
  const { hs, now = () => Date.now() } = options;
  if (!hs || !hs.pasteboard || !hs.eventtap || !hs.timer || !hs.task || !hs.fs) {
    throw new TypeError('spark-mail requires hs.pasteboard, hs.eventtap, hs.timer, hs.task and hs.fs');
  }

  const notify = require('./notify.js').notifier(hs, 'Spark Mail', 'spark-mail');

  function fail(message) {
    notify(message);
    return false;
  }

  function delay(seconds) {
    return new Promise(resolve => hs.timer.doAfter(seconds, resolve));
  }

  // Send a Spark copy shortcut and resolve with the new clipboard text once the
  // pasteboard change count moves. Electron writes the clipboard asynchronously.
  function copyWith(modifiers, key) {
    const before = hs.pasteboard.changeCount;
    hs.eventtap.keyStroke(modifiers, key);
    const deadline = now() + COPY_TIMEOUT_MS;
    const poll = () => {
      if (hs.pasteboard.changeCount !== before) return Promise.resolve(hs.pasteboard.readString());
      if (now() >= deadline) return Promise.resolve(null);
      return delay(POLL_MS / 1000).then(poll);
    };
    return poll();
  }

  // Run the copy steps with the user's clipboard saved and restored around them.
  // Only text can be restored; a non-text clipboard (an image, files) is left as
  // Spark wrote it, and an empty clipboard is cleared again.
  function capture() {
    const types = typeof hs.pasteboard.types === 'function' ? hs.pasteboard.types() || [] : [];
    const saved = hs.pasteboard.readString();
    const restore = () => {
      if (typeof saved === 'string') hs.pasteboard.writeString(saved);
      else if (types.length === 0 && typeof hs.pasteboard.clear === 'function') hs.pasteboard.clear();
    };
    return delay(0.1)
      .then(() => copyWith(['cmd'], 'l'))
      .then(text => {
        const link = typeof text === 'string' ? text.trim() : '';
        return { link: LINK_PATTERN.test(link) ? link : null };
      })
      .then(value => { restore(); return value; }, error => { restore(); throw error; });
  }

  function fetchThread(link, extraArgs = []) {
    return hs.task.runAsync(SPARK_CLI, ['thread', link, '--json', ...extraArgs], {}).then(result => {
      if (!result || result.exitCode !== 0) {
        throw new Error(`spark thread failed${result && result.stderr ? `: ${result.stderr.trim()}` : ''}`);
      }
      const thread = JSON.parse(result.stdout);
      if (!thread || !Array.isArray(thread.messages) || thread.messages.length === 0) {
        throw new Error('spark thread returned no messages');
      }
      return thread;
    });
  }

  function workDir() {
    const dir = `${String(hs.fs.tempDirectory()).replace(/\/$/, '')}/spark-mail`;
    if (!hs.fs.isDirectory(dir)) hs.fs.mkdir(dir);
    return dir;
  }

  function writeFile(path, content) {
    if (!hs.fs.write(path, content, false)) throw new Error(`Could not write ${path}`);
    return path;
  }

  function run(launchPath, args, label) {
    return hs.task.runAsync(launchPath, args, {}).then(result => {
      if (!result || result.exitCode !== 0) {
        throw new Error(`${label} failed${result && result.stderr ? `: ${result.stderr.trim()}` : ''}`);
      }
      return true;
    });
  }

  function guarded(label, body) {
    return () => Promise.resolve()
      .then(body)
      .catch(error => fail(`${label}: ${error && error.message ? error.message : String(error)}`));
  }

  const NO_SELECTION = 'No email selected in Spark (Copy Deep Link ⌘L returned nothing)';

  const toDevonthink = guarded('Send to DEVONthink', () => capture().then(({ link }) => {
    if (!link) return fail(NO_SELECTION);
    return fetchThread(link).then(thread => {
      const message = latestMessage(thread);
      const name = thread.subject || message.subject || 'Spark email';
      const path = writeFile(`${workDir()}/${fileName(name)}.md`, devonthinkMarkdown(threadMarkdown(thread), link));
      const age = messageAgeSeconds(message, now());
      return run('/usr/bin/osascript', ['-e', DEVONTHINK_SCRIPT, path, name, link, String(age)], 'DEVONthink import')
        .then(() => { hs.fs.deletePath(path); notify(`Added "${name}" to DEVONthink`); return true; });
    });
  }));

  const toThings = guarded('Send to Things', () => capture().then(({ link }) => {
    if (!link) return fail(NO_SELECTION);
    return fetchThread(link).then(thread => {
      const url = thingsURL(thread, latestMessage(thread), link);
      if (!hs.urlevent || !hs.urlevent.openURL(url)) return fail('Things did not accept the add URL');
      return true;
    });
  }));

  const toReceipts = guarded('Send to Receipts', () => capture().then(({ link }) => {
    if (!link) return fail(NO_SELECTION);
    return fetchThread(link, ['--download-attachments']).then(thread => {
      const message = latestMessage(thread);
      const pdf = pdfAttachment(message, path => hs.fs.exists(path));
      const path = pdf || writeFile(`${workDir()}/Spark-${message.id}.eml`, buildEml(message, link));
      return run('/usr/bin/open', ['-b', RECEIPTS_ID, path], 'Opening in Receipts');
    });
  }));

  return { toDevonthink, toThings, toReceipts, capture, fetchThread };
}

// ---------------------------------------------------------------------------
// Pure helpers (exported for tests)

function latestMessage(thread) {
  return thread.messages[thread.messages.length - 1];
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

// "November 12, 2026 at 1:23 PM" in local time, as Spark's Markdown copy writes it.
function formatDate(iso) {
  const d = new Date(Date.parse(iso));
  if (!Number.isFinite(d.getTime())) return '';
  const hours = d.getHours() % 12 || 12;
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()} at ${hours}:${minutes} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
}

function plainAddresses(list) {
  return (Array.isArray(list) ? list : [])
    .map(a => (a && a.name ? `${a.name} <${a.email}>` : a && a.email))
    .filter(Boolean)
    .join(', ');
}

// Same layout as Spark's "Copy as Markdown": a thread heading, then each message
// after a rule with bold From/To/Cc/Date lines and its Markdown body.
function threadMarkdown(thread) {
  const subject = thread.subject || (thread.messages[0] && thread.messages[0].subject) || 'Email';
  const parts = [`## Email thread: ${subject}`, ''];
  for (const message of thread.messages) {
    parts.push('---', '');
    const fields = [
      ['From', plainAddresses(message.from)],
      ['To', plainAddresses(message.to)],
      ['Cc', plainAddresses(message.cc)],
      ['Date', formatDate(message.date)],
    ].filter(([, v]) => v);
    parts.push(...fields.map(([k, v]) => `**${k}:** ${v}`), '');
    parts.push(String(message.body || '').replace(/\s+$/, ''), '');
  }
  return `${parts.join('\n').replace(/\s+$/, '')}\n`;
}

function devonthinkMarkdown(markdown, link) {
  return `[Open in Spark](${link})\n\n${markdown.replace(/\s+$/, '')}\n`;
}

function fileName(name) {
  const cleaned = String(name).replace(/[/:\\\u0000-\u001f]/g, '-').replace(/\s+/g, ' ').trim();
  return (cleaned || 'Spark email').slice(0, 120);
}

function messageAgeSeconds(message, nowMs) {
  const at = Date.parse(message && message.date);
  if (!Number.isFinite(at)) return -1;
  return Math.max(0, Math.round((nowMs - at) / 1000));
}

function thingsURL(thread, message, link) {
  const subject = thread.subject || message.subject || 'Email';
  const body = String(message.body || '').trim();
  const header = [
    link,
    '',
    `From: ${plainAddresses(message.from)}`,
    `Subject: ${subject}`,
  ].join('\n') + '\n\n';
  const room = Math.max(0, THINGS_NOTES_LIMIT - header.length);
  const notes = header + (body.length > room ? `${body.slice(0, Math.max(0, room - 1))}…` : body);
  const query = [
    ['title', subject],
    ['notes', notes],
    ['show-quick-entry', 'true'],
  ].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  return `things:///add?${query}`;
}

function pdfAttachment(message, exists) {
  const list = Array.isArray(message.attachments) ? message.attachments : [];
  const pdf = list.find(a => a && a.path &&
    (a.mime_type === 'application/pdf' || /\.pdf$/i.test(a.name || a.path)) && exists(a.path));
  return pdf ? pdf.path : null;
}

// --- minimal RFC 5322 message (plain text body) ---------------------------

function utf8Bytes(text) {
  const bytes = [];
  const encoded = unescape(encodeURIComponent(String(text)));
  for (let i = 0; i < encoded.length; i += 1) bytes.push(encoded.charCodeAt(i));
  return bytes;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function base64(text) {
  const bytes = utf8Bytes(text);
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const [a, b = 0, c = 0] = [bytes[i], bytes[i + 1], bytes[i + 2]];
    const n = (a << 16) | (b << 8) | c;
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] +
      (i + 1 < bytes.length ? B64[(n >> 6) & 63] : '=') +
      (i + 2 < bytes.length ? B64[n & 63] : '=');
  }
  return out;
}

function encodeHeader(value) {
  const text = String(value || '').replace(/[\r\n]+/g, ' ');
  return /^[\x20-\x7e]*$/.test(text) ? text : `=?UTF-8?B?${base64(text)}?=`;
}

function encodeAddresses(list) {
  return (Array.isArray(list) ? list : [])
    .filter(a => a && a.email)
    .map(a => (a.name ? `${encodeHeader(a.name)} <${a.email}>` : a.email))
    .join(', ');
}

function buildEml(message, link) {
  const date = new Date(Date.parse(message.date));
  const headers = [
    ['From', encodeAddresses(message.from)],
    ['To', encodeAddresses(message.to)],
    ['Cc', encodeAddresses(message.cc)],
    ['Date', Number.isFinite(date.getTime()) ? date.toUTCString().replace('GMT', '+0000') : ''],
    ['Subject', encodeHeader(message.subject)],
    ['X-Spark-Link', link],
    ['MIME-Version', '1.0'],
    ['Content-Type', 'text/plain; charset=utf-8'],
    ['Content-Transfer-Encoding', 'base64'],
  ].filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`);
  const body = base64(message.body || '').replace(/.{1,76}/g, '$&\r\n');
  return `${headers.join('\r\n')}\r\n\r\n${body}`;
}

module.exports = {
  create,
  helpers: {
    latestMessage, threadMarkdown, formatDate, devonthinkMarkdown, fileName, messageAgeSeconds,
    thingsURL, pdfAttachment, buildEml, base64, encodeHeader, LINK_PATTERN,
  },
};
