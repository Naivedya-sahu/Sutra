'use strict';
const crypto = require('crypto');

const CTRL_RE = /[\u0000-\u001f\u007f]/;

function validPath(p) {
  if (typeof p !== 'string' || p.length === 0) return false;
  if (p.includes('\\') || CTRL_RE.test(p) || p.charAt(0) === '/') return false;
  return p.split('/').every((s) => s !== '' && s !== '.' && s !== '..' && !s.includes(':'));
}

function isPrivate(fm) {
  if (!fm || typeof fm !== 'object') return true;
  if (fm.private) return true;
  return typeof fm.visibility === 'string' && fm.visibility.trim().toLowerCase() === 'private';
}

function lane(path, fm, inbox = 'Inbox.md', notes = 'Inbox') {
  if (!validPath(path) || isPrivate(fm)) return null;
  if (!path.endsWith('.md')) return null;
  if (path.startsWith('_inbox/')) return 'Proposals';
  if (path === inbox) return 'Tasks';
  if (path.startsWith(notes + '/')) return 'Notes';
  return null;
}

function revision(path, text) {
  if (typeof path !== 'string' || typeof text !== 'string') throw new TypeError('revision: path and text must be strings');
  return crypto.createHash('sha256').update(JSON.stringify([path, text]), 'utf8').digest('hex');
}

module.exports = { lane, revision };