'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { lane, revision } = require('./src-sutra/triage.cjs');

const GOLDEN = '4478238b687c608af1041343c531cc03393da780e0f113b3fdead93316255c0c';

test('exact inbox path is Tasks', () => {
  assert.equal(lane('Inbox.md', {}), 'Tasks');
  assert.equal(lane('Inbox.md', { private: false, visibility: 'public' }), 'Tasks');
});

test('inbox matching is exact and case-sensitive', () => {
  assert.equal(lane('inbox.md', {}), null);
  assert.equal(lane('INBOX.md', {}), null);
  assert.equal(lane('Inbox.mdx', {}), null);
  assert.equal(lane('a/Inbox.md', {}), null); // duplicate basename below root is not the inbox file
});

test('md descendants of notes are Notes', () => {
  assert.equal(lane('Inbox/a.md', {}), 'Notes');
  assert.equal(lane('Inbox/deep/x/y.md', {}), 'Notes');
  assert.equal(lane('Inbox', {}), null);
  assert.equal(lane('Inbox/a.txt', {}), null);
  assert.equal(lane('Inbox/a.MD', {}), null);
});

test('md descendants of _inbox are Proposals', () => {
  assert.equal(lane('_inbox/a.md', {}), 'Proposals');
  assert.equal(lane('_inbox/deep/x.md', {}), 'Proposals');
  assert.equal(lane('_inbox', {}), null);
  assert.equal(lane('_inbox/a.txt', {}), null);
});

test('prefix confusion and duplicate basenames do not leak', () => {
  assert.equal(lane('InboxOther/a.md', {}), null);
  assert.equal(lane('Inboxx/a.md', {}), null);
  assert.equal(lane('_inboxx/a.md', {}), null);
  assert.equal(lane('x_inbox/a.md', {}), null);
  assert.equal(lane('Inbox.md/Inbox.md', {}), null);
  assert.equal(lane('Inbox/Inbox.md', {}), 'Notes'); // basename repeats, dir context wins
  assert.equal(lane('_inbox/Inbox.md', {}), 'Proposals');
});

test('hidden names are literal; dot segments are rejected', () => {
  assert.equal(lane('.Inbox.md', {}), null);
  assert.equal(lane('.hidden/x.md', {}), null); // only literal 'Inbox' dir is notes
  assert.equal(lane('.hidden/x.md', {}, 'Inbox.md', '.hidden'), 'Notes');
  assert.equal(lane('_inbox/.draft.md', {}), 'Proposals'); // dot-name segment is allowed
  for (const bad of ['./Inbox.md', 'a/./b.md', 'a/../b.md', 'a//b.md', 'Inbox.md/', '']) {
    assert.equal(lane(bad, {}), null, `bad path: ${JSON.stringify(bad)}`);
  }
});

test('absolute, backslash and control-char paths are null', () => {
  assert.equal(lane('/Inbox.md', {}), null);
  assert.equal(lane('/abs/Inbox.md', {}), null);
  assert.equal(lane('C:/Notes/Inbox.md', {}), null);
  assert.equal(lane('a\\b.md', {}), null);
  assert.equal(lane('Inbox\u0000.md', {}), null);
  assert.equal(lane('a\nb.md', {}), null);
  assert.equal(lane('a\x7fb.md', {}), null);
});

test('configurable inbox and notes paths', () => {
  assert.equal(lane('TODO.md', {}, 'TODO.md', 'Memo'), 'Tasks');
  assert.equal(lane('Memo/x.md', {}, 'TODO.md', 'Memo'), 'Notes');
  assert.equal(lane('_inbox/x.md', {}, 'TODO.md', 'Memo'), 'Proposals');
  assert.equal(lane('Inbox.md', {}, 'TODO.md', 'Memo'), null);
  assert.equal(lane('Memo', {}, 'TODO.md', 'Memo'), null);
  assert.equal(lane('Notes/a.md', {}, 'Inbox.md', 'Notes'), 'Notes');
  assert.equal(lane('Inbox/a.md', {}, 'Inbox.md', 'Notes'), null);
});

test('private or unknown frontmatter yields null', () => {
  assert.equal(lane('Inbox.md', null), null);
  assert.equal(lane('Inbox.md', undefined), null);
  assert.equal(lane('Inbox.md', 'private'), null);
  assert.equal(lane('Inbox.md', { private: true }), null);
  assert.equal(lane('Inbox.md', { private: 'yes' }), null);
  assert.equal(lane('_inbox/x.md', { private: false }), 'Proposals');
  assert.equal(lane('Inbox.md', { visibility: 'private' }), null);
  assert.equal(lane('Inbox.md', { visibility: '  PRIVATE ' }), null);
  assert.equal(lane('Inbox.md', { visibility: 'Public' }), 'Tasks');
});

test('revision is sha256 of JSON.stringify([path, text])', () => {
  const expected = crypto.createHash('sha256')
    .update(JSON.stringify(['Inbox.md', 'hello']), 'utf8').digest('hex');
  assert.equal(revision('Inbox.md', 'hello'), expected);
  assert.equal(revision('Inbox.md', 'hello'), GOLDEN);
  assert.match(revision('Inbox.md', 'hello'), /^[0-9a-f]{64}$/);
  assert.equal(revision('a.md', 'héllo → ✅'), crypto.createHash('sha256')
    .update(JSON.stringify(['a.md', 'héllo → ✅']), 'utf8').digest('hex'));
});

test('revision changes with path or text and is stable', () => {
  const a = revision('Inbox.md', 'hello');
  assert.equal(a, revision('Inbox.md', 'hello'));
  assert.notEqual(a, revision('Inbox.md', 'world'));
  assert.notEqual(a, revision('Tasks.md', 'hello'));
  assert.notEqual(a, revision('Inbox.md', ''));
});

test('revision rejects non-strings', () => {
  assert.throws(() => revision(1, 'x'), TypeError);
  assert.throws(() => revision('x', 1), TypeError);
  assert.throws(() => revision(null, 'x'), TypeError);
  assert.throws(() => revision('x'), TypeError);
  assert.throws(() => revision('x', undefined), TypeError);
});