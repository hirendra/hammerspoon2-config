const test = require('node:test');
const assert = require('node:assert/strict');

// scripts/export-public.cjs builds the public copy. These cover the parts that decide
// what leaves the machine: private blocks, references to unexported files, leaks.
const { EXCLUDE, stripPrivate, stripPrivateCode, excludedReferences, leaks, wordLeaks, parseArgs } = require('../scripts/export-public.cjs');
const { regexLiteral } = require('../scripts/personal-strings.cjs');

test('personal settings, agent notes and working logs are never exported', () => {
  for (const file of ['config/user.js', 'CLAUDE.md', 'docs/TODO.md', 'docs/MIGRATION.md']) assert.ok(EXCLUDE.includes(file), file);
  assert.ok(!EXCLUDE.includes('config/user.example.js'));
  assert.ok(!EXCLUDE.includes('tests/fixtures/user.js'));
});

test('private blocks are removed, inline and across lines', () => {
  assert.equal(stripPrivate('a <!-- private -->secret<!-- /private --> b\n'), 'a b\n');
  assert.equal(stripPrivate('one\n<!-- private -->\n| [TODO](TODO.md) |\n<!-- /private -->\ntwo\n'), 'one\ntwo\n');
  assert.equal(stripPrivate('no markers\n'), 'no markers\n');
  // A marker quoted in backticks is text about markers, not a marker: an earlier
  // export took the CHANGELOG's quoted one for real and dropped 29 versions.
  const quoted = 'It removes `<!-- private -->` blocks.\nmiddle\nend.<!-- private --> secret<!-- /private -->\n';
  assert.equal(stripPrivate(quoted), 'It removes `<!-- private -->` blocks.\nmiddle\nend.\n');
  assert.equal(stripPrivate('between `<!-- private -->` and\n`<!-- /private -->` lines\n'), 'between `<!-- private -->` and\n`<!-- /private -->` lines\n');
});

test('private blocks in code are removed as whole lines, keeping the code around them', () => {
  const src = [
    'const a = 1;',
    '  // <private>',
    '  secret();',
    '  // </private>',
    'const b = 2;',
    '// <private> one-line comment marker',
    'x();',
    '// </private> closes it',
    '',
  ].join('\n');
  assert.equal(stripPrivateCode(src), 'const a = 1;\nconst b = 2;\n');
  assert.equal(stripPrivateCode('a <!-- private -->kept<!-- /private -->\n'), 'a <!-- private -->kept<!-- /private -->\n', 'Markdown markers mean nothing in code');
});

test('private words are found in any letter case, with file and line', () => {
  const files = [['a.md', 'one\nUses SecretApp here\n'], ['b.js', 'secretapp()\nfine\n']];
  assert.deepEqual(wordLeaks(files, ['SecretApp']), ['a.md:2 contains "SecretApp"', 'b.js:1 contains "SecretApp"']);
  assert.deepEqual(wordLeaks(files, []), []);
});

test('publicExport settings: files left out and words that must not be published', () => {
  const { publicExportSettings } = require('../scripts/personal-strings.cjs');
  const path = require('node:path');
  const settings = publicExportSettings(path.join(__dirname, '..'), { userFile: path.join(__dirname, 'fixtures', 'user.js') });
  assert.deepEqual(settings, { exclude: [], privateWords: [] });
  assert.deepEqual(publicExportSettings('/nonexistent', { userFile: '/nonexistent/user.js' }), { exclude: [], privateWords: [] });
});

test('a public doc that names an unexported file is reported', () => {
  const found = excludedReferences([['README.md', 'see docs/TODO.md'], ['init.js', 'TODO.md in code is fine'], ['docs/X.md', 'edit config/user.js']]);
  assert.deepEqual(found, ['README.md:1 mentions TODO.md']);
});

test('personal values are found with their file and line', () => {
  assert.deepEqual(leaks([['a.js', 'x\nssid MyNet here'], ['b.md', 'clean']], ['MyNet']), ['a.js:2 contains "MyNet"']);
  assert.equal(regexLiteral(/^10\.1\./), '10.1.');
});

test('options default to a sibling public clone and HEAD', () => {
  const options = parseArgs(['--push']);
  assert.equal(options.ref, 'HEAD');
  assert.equal(options.push, true);
  assert.match(options.to, /hammerspoon2-public$/);
  assert.throws(() => parseArgs(['--bogus']), /Unknown option/);
});

// Original Spoon authors keep their published emails; this config's author is
// credited with the GitHub noreply address only.
test('Spoon manifests credit this config\'s author without a personal email (Spoons/Layouts.spoon2/spoon.json)', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const spoons = path.join(__dirname, '..', 'Spoons');
  for (const dir of fs.readdirSync(spoons).filter(name => name.endsWith('.spoon2'))) {
    const author = JSON.parse(fs.readFileSync(path.join(spoons, dir, 'spoon.json'), 'utf8')).author || '';
    if (!/Hiren/.test(author)) continue;
    for (const email of author.match(/[^\s<>]+@[^\s<>]+/g) || []) {
      assert.match(email, /@users\.noreply\.github\.com$/, `${dir} author email`);
    }
  }
  const layouts = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'Spoons/Layouts.spoon2/spoon.json'), 'utf8'));
  assert.match(layouts.author, /<2035323\+hirendra@users\.noreply\.github\.com>/);
});
