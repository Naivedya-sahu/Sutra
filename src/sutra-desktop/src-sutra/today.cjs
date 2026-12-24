'use strict';
/* Today, and the parts of Sutra that adapt: the week thread, the one next thing, the routine by time of day,
   the single daily proposal and the Shape Sutra dialog. Rules live in adapt.cjs. */
const A = require('./adapt.cjs');
const DAY = 'YYYY-MM-DD';
const ob = () => require('obsidian');
const shape = (v) => A.shape(v.plugin.cfg.shape);
const get = (o, k) => k.split('.').reduce((x, p) => x?.[p], o);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function put(cfg, k, val) { const ps = k.split('.'), last = ps.pop(); if (ps[0] === 'shape') cfg.shape = A.shape(cfg.shape); ps.reduce((o, p) => o[p], cfg)[last] = val; }

/* ---------- learning: which place comes first in each part of the day, and which side blocks are used. Days only, no text ---------- */
const place = (u) => { const p = u.section && !['Today', 'Projects', 'Study'].includes(u.section) ? `${u.root}/${u.section}` : u.root; return p in A.PLACES ? p : null; };
function mark(v, key, once) {
  const P = v.plugin, L = P.cfg.learn, today = v.S.today(), row = L.days[today] || {};
  if (!L.on || key in row || (once && Object.keys(row).some((k) => k.startsWith(once)))) return;
  A.note(L.days, today, key); P.saveQuiet();
}
function went(v, u) { const p = place(u), part = A.part(ob().moment().hour()); if (p) mark(v, `first:${part}=${p}`, `first:${part}=`); }
function touch(v, e) {
  const el = e.target; if (!el.closest) return;
  const b = el.closest('[data-block]')?.dataset.block; if (b) mark(v, 'block:' + b);
  if (!el.closest('.atd-roots,.su-tabs,.su-ribbon')) went(v, v.ui); /* staying and working here counts as choosing it */
}
/* the chosen start screen, once per launch */
function begin(v) {
  const P = v.plugin; if (P.begun) return; P.begun = true;
  const p = shape(v).start[A.part(ob().moment().hour())]; if (!p || v.ui.root !== 'dailies' || v.ui.section || v.ui.note || v.ui.plan) return;
  const [root, section] = p.split('/');
  if (root === 'journal') return () => v.goJournal();
  Object.assign(v.ui, { root, section: section || null });
}
/* Activity notes of the last four weeks, read once a day */
function learned(v) {
  const P = v.plugin, today = v.S.today(), none = { ticks: {}, sessions: [] };
  if (!P.cfg.learn.on) return none;
  if (P.seen?.day === today) return P.seen.data || none;
  const seen = P.seen = { day: today, data: null }, since = P.cfg.learn.since;
  (async () => {
    const logs = {}, m = ob().moment();
    for (let i = 0; i < 28; i++) { const d = m.clone().subtract(i, 'day').format(DAY); if (d <= since) break; const l = await v.S.readLog(d); if (l.length) logs[d] = l; }
    if (P.seen !== seen) return; /* forgotten or switched off while reading */
    seen.data = A.digest(logs);
    if (Object.keys(logs).length) P.views().forEach((x) => x.requestRender());
  })().catch((e) => { seen.error = e.message; console.error('Sutra: Activity notes not read', e); }); /* nothing is proposed; Shape Sutra says why */
  return none;
}
function dress(v) {
  const s = shape(v), c = v.contentEl.classList;
  c.toggle('su-calm', s.density === 'calm'); c.toggle('su-dense', s.density === 'dense'); c.toggle('su-nocount', !s.counts);
}
function arrange(v, el) {
  const s = shape(v);
  for (const b of s.right) { const c = el.querySelector(`:scope > [data-block="${b}"]`); if (!c) continue; if (s.hidden.includes(b)) c.remove(); else el.append(c); }
  if (!el.childElementCount) v.action(el, 'shape', 'sliders-horizontal', 'Shape Sutra', () => dialog(v.plugin));
}

/* ---------- Today ---------- */
function draw(v, body, D) {
  const top = body.createDiv('su-top'), s = shape(v); v.todayH ||= v.todayHelp(); head(v, top, D);
  const list = rows(v, D), grid = body.createDiv('su-day' + (s.first === 'routine' ? ' is-flip' : ''));
  const col = (cls, title, n) => { const c = grid.createDiv('su-col ' + cls), h = c.createDiv('su-colh'); h.createEl('h3', { text: title }); if (n) h.createSpan({ cls: 'su-n', text: String(n) }); return [c, h]; };
  const rest = list.tasks.filter((x) => x.id !== v.nowId), open = rest.filter((x) => !x.done), done = rest.filter((x) => x.done);
  const [tc] = col('su-tasks', 'Tasks', open.length);
  v.list(tc, [...open, ...(done.length ? [{ sep: `Done · ${done.length}` }, ...done] : [])], (el, x) => (x.sep ? el.createDiv({ cls: 'su-part', text: x.sep }) : v.taskRow(el, x.t, { compact: true })), 'tasks today');
  v.taskAdder(tc, '+ task   #area @fri @18:00 !', (text, rec) => v.S.addTask(text, null, rec), 'su-add');
  const left = list.routine.filter((x) => !x.done && x.id !== v.nowId), [rc, rh] = col('su-routine', 'Routine', left.length);
  v.action(rh, 'edit', 'sliders-horizontal', 'Edit the routine: habits and chores', () => v.go({ detail: 'periodic' }));
  if (!D.habits.length) rc.createEl('button', { cls: 'su-hint-b', text: 'Add your first habit or chore' }).onclick = () => v.go({ detail: 'periodic' });
  else v.list(rc, groups(v, list.routine.filter((x) => x.id !== v.nowId)), (el, x) => (x.sep ? el.createDiv({ cls: 'su-part' + (x.now ? ' is-now' : ''), text: x.sep }) : beadRow(v, el, x)), 'routine items');
  offer(v, rc, D);
}
function rows(v, D) {
  const H = v.todayH, seen = learned(v), items = v.dailyItems(D);
  const tasks = items.filter((x) => x.kind === 'task').map((x) => ({ ...x, id: H.tkey(x.t), name: x.t.text, at: x.t.at, due: H.actionDay(x.t), sort: H.sortOf(x.t) }));
  tasks.sort((a, b) => a.done - b.done || H.sortRank(a.t) - H.sortRank(b.t) || (a.at || '99').localeCompare(b.at || '99') || (a.due || '').localeCompare(b.due || ''));
  const routine = items.filter((x) => x.kind !== 'task').map((x) => ({ ...x, id: 'habit:' + x.h.name, name: x.h.name, cadence: v.S.cad(x.h.cadence), usual: A.usual(seen.ticks[x.h.name]) }));
  return { tasks, routine };
}
function groups(v, list) {
  const daily = list.filter((x) => x.cadence === 'daily'), s = shape(v), now = A.part(ob().moment().hour()), out = [], sink = (a) => [...a.filter((x) => !x.done), ...a.filter((x) => x.done)];
  const add = (sep, a, on) => a.length && out.push({ sep, now: on }, ...sink(a));
  if (s.flow) { A.PARTS.forEach((p) => add(p[0].toUpperCase() + p.slice(1), daily.filter((x) => x.usual === p), p === now)); add('Any time', daily.filter((x) => !x.usual)); }
  else out.push(...sink(daily));
  add('This week', list.filter((x) => x.cadence === 'weekly')); add('This month', list.filter((x) => x.cadence === 'monthly'));
  return out;
}
function beadRow(v, el, x) {
  const r = el.createDiv('atd-row atd-per' + (x.done ? ' is-done' : '')); v.cb(r, x.done, () => v.S.toggleHabit(x.h)); r.createSpan({ cls: 'atd-tx', text: x.name });
  if (x.cadence !== 'daily') return;
  const ev = v.habitDays(x.h, 7), n = ev.filter((d) => d.done).length, th = r.createSpan({ cls: 'su-thr', attr: { role: 'img', 'aria-label': `${n} of the last 7 days`, title: `${n} of the last 7 days` } });
  ev.forEach((d) => th.createEl('i', { cls: (d.done ? 'is-x' : '') + (d.today ? ' is-t' : '') }));
}
/* date, week thread and the next thing; redrawn alone after a tick, so the lists keep their place */
function head(v, top, D) {
  const { moment } = ob(), H = v.todayH, s = shape(v), S = v.S, T = v.trackerData(D), now = moment(), today = S.today();
  top.empty();
  const mast = top.createDiv('su-mast'), when = mast.createDiv('su-when');
  when.createEl('h2', { text: now.format('dddd') }); when.createSpan({ text: now.format('D MMMM') });
  if (s.week) {
    const th = mast.createDiv({ cls: 'su-week', attr: { role: 'group', 'aria-label': 'Routine this week' } });
    T.week.days.forEach((x) => { const k = x.d.format(DAY), p = x.total && k <= today ? x.done / x.total : 0, label = `${x.d.format('dddd')}${k > today ? '' : `: ${x.done} of ${x.total} routine items`}`;
      const b = th.createEl('button', { cls: 'su-bead' + (k === today ? ' is-t' : k > today ? ' is-f' : '') + (p >= 1 ? ' is-full' : ''), attr: { 'aria-label': label, title: label } });
      b.createEl('i').style.setProperty('--p', Math.round(p * 100) + '%'); b.createSpan({ text: x.d.format('dd')[0] }); b.onclick = () => v.go({ list: { kind: 'day', day: k } }); });
  }
  const line = top.createDiv('su-line'), facts = line.createEl('button', { cls: 'su-facts', attr: { title: 'Open the tracker' } });
  [[`${T.td.done} of ${T.td.total}`, 'routine'], [H.fmtMin(T.focusToday), 'focus'], [String(T.doneWeek), 'tasks done this week']].forEach(([b, t]) => { const f = facts.createSpan(); f.createEl('b', { text: b }); f.appendText(' ' + t); });
  facts.onclick = () => v.go({ list: { kind: 'tracker', tab: 'week' } });
  const peek = line.createDiv('su-peek');
  [['expenses', 'Expenses'], ['updates', 'Updates']].forEach(([id, text]) => { const on = v.ui.trackerTab === id, b = peek.createEl('button', { text, cls: on ? 'is-active' : '', attr: { 'aria-expanded': String(on) } }); if (id === 'updates') v.countAt(b); b.onclick = () => { v.ui.trackerTab = on ? 'summary' : id; v.refreshExpenses(); }; });
  v.action(peek, 'shape', 'sliders-horizontal', 'Shape Sutra', () => dialog(v.plugin));
  v.trackerStrip(top, T);
  v.nowId = null; if (s.now) nextBox(v, top, D);
}
function refresh(v, D) { const top = v.contentEl.querySelector('.su-top'); if (top && v.todayH) { head(v, top, D); v.iconify(top); } }

function nextBox(v, top, D) {
  const { moment, Notice } = ob(), S = v.S, P = v.plugin, today = S.today(), { tasks, routine } = rows(v, D), open = [...tasks, ...routine].filter((x) => !x.done);
  if (v.later?.day !== today) v.later = { day: today, ids: [] };
  const n = moment(), pick = A.nextUp(open, { today, minute: n.hour() * 60 + n.minute(), now: A.part(n.hour()), skip: v.later.ids });
  const box = top.createDiv('su-now' + (pick ? '' : ' is-clear')), text = box.createDiv('su-now-t');
  if (!pick) {
    text.createDiv({ cls: 'su-now-h', text: open.length ? 'You have set the rest aside' : tasks.length + routine.length ? 'Everything for today is done' : 'Nothing is planned for today' });
    text.createDiv({ cls: 'su-now-w', text: open.length ? `${open.length} open, whenever you want them.` : 'The rest of the day is yours.' });
    if (open.length) box.createEl('button', { text: 'Show them again' }).onclick = () => { v.later = null; v.render(); };
    return;
  }
  const x = pick.item, plan = x.t?.ctx?.[0] && D.byPath[x.t.ctx[0]], T = P.timer; v.nowId = x.id;
  text.createDiv({ cls: 'su-now-h', text: x.name }); text.createDiv({ cls: 'su-now-w', text: pick.why + (plan ? ` · ${plan.title}` : x.t?.course ? ` · ${x.t.course}` : '') });
  const acts = box.createDiv('su-now-a'), b = (label, cls, fn, title) => { const e = acts.createEl('button', { text: label, cls, attr: title ? { title } : {} }); e.onclick = async () => { e.disabled = true; try { await fn(); } catch (er) { new Notice(er.message); } finally { e.disabled = false; } }; return e; };
  b('Done', 'mod-cta', async () => { if (x.t) await v.checkTask(x.t); else await S.toggleHabit(x.h); S.dirty = true; await v.render(); });
  if (!T.started) b(`Focus ${P.cfg.focusMin} min`, '', () => { T.target = plan ? plan.file.path : ''; P.startTimer(x.name); } /* the time belongs to the task shown, not to the last project */);
  else { const e = acts.createSpan({ cls: 'su-now-r' }); e.createSpan({ text: 'In focus ' }); e.createSpan({ cls: 'atd-timer-t' }); }
  b('Not now', 'su-quiet', () => { v.later.ids.push(x.id); return v.render(); }, 'Show the next one. Nothing is changed or logged.');
}

/* ---------- one proposal a day ---------- */
function context(v, D) {
  const daily = v.S.daily(), seen = learned(v), rates = daily.filter((h) => !h.days).map((h) => { const ev = v.habitDays(h, 42), n = (a) => a.filter((d) => d.done).length; return { name: h.name, recent: n(ev.slice(28)) / 14, before: n(ev.slice(0, 28)) / 28 }; });
  return { saved: v.plugin.cfg.shape, days: v.plugin.cfg.learn.days, seen, routine: daily.map((h) => h.name), rates, focusMin: v.plugin.cfg.focusMin, today: v.S.today() };
}
/* One change at a time, all or nothing: what cannot be saved is taken back and said. */
function change(P, fn) {
  const job = async () => {
    const C = P.cfg, T = P.timer, was = structuredClone({ shape: C.shape, learn: C.learn, focusMin: C.focusMin }), fit = () => { if (!T.started && !T.end) T.dur = T.left = C.focusMin * 60; };
    try { fn(C); if (C.focusMin !== was.focusMin) fit(); await P.saveSettings(); }
    catch (e) { const moved = C.focusMin !== was.focusMin; Object.assign(C, was); if (moved) fit(); P.views().forEach((v) => v.requestRender()); new (ob().Notice)('Not saved, so nothing changed: ' + e.message, 8000); }
  };
  return (P.changing = (P.changing || Promise.resolve()).then(job));
}
function accept(v, p) {
  const today = v.S.today();
  return change(v.plugin, (C) => {
    const L = C.learn, was = {}; if (L.last === today) return; /* answered already, in another pane */
    for (const k of Object.keys(p.set)) { was[k] = structuredClone(get(C, k)); put(C, k, structuredClone(p.set[k])); }
    L.applied = [{ id: p.id, title: p.title, day: today, was, set: structuredClone(p.set) }, ...L.applied].slice(0, 20); L.answers[p.id] = A.rest(today); L.last = today;
  });
}
/* Takes back this one change. What you set by hand since then stays. */
function undo(P, a) {
  return change(P, (C) => {
    const L = C.learn, i = L.applied.findIndex((x) => x.id === a.id && x.day === a.day); if (i < 0) return;
    L.applied.splice(i, 1); L.answers[a.id] = 'never'; let kept = false;
    for (const k of Object.keys(a.was)) {
      const now = get(C, k);
      if (same(now, a.set[k])) put(C, k, structuredClone(a.was[k]));
      else if (k === 'shape.hidden') put(C, k, now.filter((b) => a.was[k].includes(b) || !a.set[k].includes(b)));
      else kept = true;
    }
    if (kept) new (ob().Notice)('You changed this yourself since then, so it stays as you set it.');
  });
}
function offer(v, el, D) {
  const P = v.plugin, L = P.cfg.learn, today = v.S.today(); if (!L.on) return;
  const box = (title, why) => { const c = el.createDiv({ cls: 'su-offer', attr: { role: 'note' } }); ob().setIcon(c.createSpan('su-offer-i'), 'sprout'); const t = c.createDiv(); t.createDiv({ cls: 'su-offer-h', text: title }); t.createDiv({ cls: 'su-now-w', text: why }); return t.createDiv('su-offer-a'); };
  const done = L.applied[0]; if (done?.day === today) { box('Changed to fit how you work', done.title.replace(/\?$/, '.')).createEl('button', { text: 'Undo' }).onclick = () => undo(P, done); return; }
  const p = A.next(A.proposals(context(v, D)), L, today); if (!p) return;
  const acts = box(p.title, p.why), b = (text, fn, cls = '') => { acts.createEl('button', { text, cls }).onclick = fn; }, answer = (a) => change(P, (C) => { C.learn.answers[p.id] = a; C.learn.last = today; });
  if (p.set) b('Change it', () => accept(v, p)); else b('Open routine', async () => { await answer(A.rest(today)); v.go({ detail: p.open }); });
  b('Not now', () => answer(A.rest(today)), 'su-quiet'); b('Never', () => answer('never'), 'su-quiet');
}

/* ---------- Shape Sutra: every choice by hand, applied at once ---------- */
function dialog(P) {
  const { Modal, Setting, setIcon, moment } = ob(), m = new Modal(P.app); m.modalEl.addClass('su-dialog', 'su-shape'); m.titleEl.setText('Shape Sutra');
  const v = P.views()[0], el = m.contentEl; let focus = '';
  const set = (k, val) => change(P, (C) => put(C, k, val)).then(paint);
  const paint = () => {
    const top = m.modalEl.scrollTop; el.empty(); const s = A.shape(P.cfg.shape), L = P.cfg.learn;
    el.createDiv({ cls: 'su-hint', text: 'Everyone starts with the same Sutra. Change anything here; it applies at once and never touches your notes.' });
    const row = (name, desc) => { const r = new Setting(el).setName(name); if (desc) r.setDesc(desc); return r; }, tog = (k, name, desc) => row(name, desc).addToggle((t) => t.setValue(s[k]).onChange((x) => set('shape.' + k, x)));
    const pick = (k, name, opts, desc) => row(name, desc).addDropdown((d) => { opts.forEach(([a, b]) => d.addOption(a, b)); d.setValue(get(s, k)).onChange((x) => set('shape.' + k, x)); });
    el.createEl('h3', { text: 'Today' });
    tog('now', 'Next thing', 'One item at the top, with the reason it was chosen.'); tog('week', 'Week thread', 'Seven beads, filled by that day’s routine.');
    pick('first', 'Comes first', [['tasks', 'Tasks'], ['routine', 'Routine']]); tog('flow', 'Routine by time of day', 'Grouped by when you usually tick each item. Items without a clear time stay under Any time.');
    tog('counts', 'Numbers', 'Off hides counts and totals. Lists stay the same.');
    el.createEl('h3', { text: 'Right side' });
    const list = el.createDiv({ cls: 'su-blocks', attr: { role: 'list' } }), move = (b, to) => { const o = s.right.filter((x) => x !== b); o.splice(to, 0, b); focus = b; return set('shape.right', o); };
    s.right.forEach((b, i) => {
      const off = s.hidden.includes(b), r = list.createDiv({ cls: 'su-block' + (off ? ' is-off' : ''), attr: { role: 'listitem', draggable: 'true', 'data-b': b } }); setIcon(r.createSpan('su-grip'), 'grip-vertical'); r.createSpan({ cls: 'su-block-n', text: A.BLOCKS[b] });
      const btn = (icon, label, fn, dis) => { const e = r.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': `${label} ${A.BLOCKS[b]}`, title: label } }); setIcon(e, icon); e.disabled = !!dis; e.onclick = fn; return e; };
      const up = btn('arrow-up', 'Move up', () => move(b, i - 1), !i); btn('arrow-down', 'Move down', () => move(b, i + 1), i === s.right.length - 1);
      btn(off ? 'eye-off' : 'eye', off ? 'Show' : 'Hide', () => set('shape.hidden', off ? s.hidden.filter((x) => x !== b) : [...s.hidden, b]));
      r.ondragstart = (e) => { e.dataTransfer.setData('text/plain', b); r.addClass('is-drag'); }; r.ondragend = () => r.removeClass('is-drag'); r.ondragover = (e) => e.preventDefault();
      r.ondrop = (e) => { e.preventDefault(); const from = e.dataTransfer.getData('text/plain'); if (from !== b && from in A.BLOCKS) move(from, i); };
      if (focus === b) { (up.disabled ? r.querySelector('button:not(:disabled)') : up).focus(); focus = ''; }
    });
    el.createEl('h3', { text: 'Whole view' });
    pick('density', 'Spacing', [['calm', 'Calm'], ['standard', 'Standard'], ['dense', 'Dense']]); tog('graph', 'Graph on the left');
    A.PARTS.forEach((p) => pick('start.' + p, `Open in the ${p}`, [['', 'Today'], ...Object.entries(A.PLACES).filter(([k]) => k !== 'dailies')], p === 'morning' ? 'The first screen when Obsidian starts.' : ''));
    el.createEl('h3', { text: 'Learning' });
    row('Learn from use', 'Which place you open first, which side blocks you use, and the tick times already in your Activity notes. It stays in this vault and is kept for six weeks. Your answers to proposals stay until you forget them. No text is stored. Sutra may propose one change a day; it never changes anything by itself.').addToggle((t) => t.setValue(L.on).onChange((x) => change(P, (C) => { C.learn.on = x; P.seen = null; }).then(paint)));
    const known = Object.entries(P.seen?.data?.ticks || {}).map(([n, t]) => [n, A.usual(t)]).filter(([, p]) => p), n = Object.keys(L.days).length;
    const facts = el.createDiv('su-learned'); facts.createDiv({ text: n || known.length ? `${n} ${n === 1 ? 'day' : 'days'} of use so far.` : 'Nothing learned yet.' }); if (P.seen?.error) facts.createDiv({ text: 'Your Activity notes could not be read today: ' + P.seen.error });
    A.PARTS.forEach((p) => { const a = known.filter(([, x]) => x === p).map(([x]) => x); if (a.length) facts.createDiv({ text: `Usually in the ${p}: ${a.join(', ')}.` }); });
    L.applied.forEach((a) => { const r = facts.createDiv('su-learned-r'); r.createSpan({ text: `${moment(a.day).format('D MMM')} · ${a.title.replace(/\?$/, '')}` }); r.createEl('button', { text: 'Undo' }).onclick = () => undo(P, a).then(paint); });
    new Setting(el).addButton((b) => b.setButtonText('Forget what Sutra learned').onClick(() => change(P, (C) => { Object.assign(C.learn, { days: {}, answers: {}, last: '', applied: [], since: P.store.today() }); P.seen = null; }).then(paint))).addButton((b) => b.setButtonText('Back to day one').onClick(() => change(P, (C) => { C.shape = structuredClone(A.DAY_ONE); }).then(paint)));
    m.modalEl.scrollTop = top;
  };
  if (v) learned(v); paint(); m.open(); return m;
}
/* the items a badge counts, on the page it opens */
function dueList(v, body, tasks, label) {
  if (!tasks.length) return;
  const H = v.todayH ||= v.todayHelp(), c = body.createDiv('su-col su-due'), h = c.createDiv('su-colh');
  h.createEl('h3', { text: 'Due now' }); h.createSpan({ cls: 'su-n', text: String(tasks.length) });
  v.list(c, [...tasks].sort((a, b) => H.sortRank(a) - H.sortRank(b) || H.actionDay(a).localeCompare(H.actionDay(b))), (el, t) => v.taskRow(el, t, { compact: true }), label);
}
module.exports = { draw, dueList, refresh, dialog, went, touch, begin, dress, arrange, shape, accept, undo };
