'use strict';
/* What Sutra learns from use, and the one change it may propose. Pure: no files, no clock, no app.
   Everyone starts from DAY_ONE. Nothing here moves the screen by itself: a proposal carries its evidence and
   is applied only when accepted, because a layout that rearranges itself costs more than it saves. */
const PARTS = ['morning', 'afternoon', 'evening'];
const BLOCKS = { music: 'Music', clock: 'Clock and timers', calendar: 'Calendar', tasks: 'Tasks', deadlines: 'Deadlines' };
const TOUCHED = ['music', 'tasks']; /* the others are useful just by being looked at, so "never clicked" proves nothing */
const PLACES = { dailies: 'Today', 'dailies/Continuity': 'Continuity', 'dailies/Inbox': 'Inbox', journal: 'Journal', work: 'Projects', 'work/Research': 'Research', 'work/Development': 'Devspace', academics: 'Study', 'academics/Reference Library': 'Reference Library' };
const DAY_ONE = { start: { morning: '', afternoon: '', evening: '' }, right: Object.keys(BLOCKS), hidden: [], first: 'tasks', now: true, week: true, graph: true, flow: false, density: 'standard', counts: true };
const KEEP = 42, MIN_DAYS = 7;
const part = (hour) => (hour >= 5 && hour < 12 ? 'morning' : hour >= 12 && hour < 17 ? 'afternoon' : 'evening');
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
/* names a habit in saved answers without saving its text */
const code = (s) => { let h = 5381; for (const c of s) h = (h * 33 ^ c.codePointAt(0)) >>> 0; return h.toString(36); };
const back = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') - n * 864e5).toISOString().slice(0, 10);

/* saved choices, cleaned: unknown blocks go, blocks added by a later version appear at the end */
function shape(saved) {
  const s = saved && typeof saved === 'object' ? saved : {}, all = Object.keys(BLOCKS), listed = Array.isArray(s.right) ? s.right : [];
  const right = [...new Set(listed.filter((x) => all.includes(x)))];
  const flag = (k) => (typeof s[k] === 'boolean' ? s[k] : DAY_ONE[k]);
  return {
    start: Object.fromEntries(PARTS.map((p) => [p, typeof s.start?.[p] === 'string' && own(PLACES, s.start[p]) ? s.start[p] : ''])),
    right: [...right, ...all.filter((x) => !right.includes(x))], hidden: (Array.isArray(s.hidden) ? s.hidden : []).filter((x) => all.includes(x)),
    first: s.first === 'routine' ? 'routine' : 'tasks', now: flag('now'), week: flag('week'), graph: flag('graph'), flow: flag('flow'), counts: flag('counts'),
    density: ['calm', 'standard', 'dense'].includes(s.density) ? s.density : 'standard',
  };
}

/* counts only: day → { "first:evening=academics": 1, "block:tasks": 4 }. No titles, no text. */
function note(days, day, key) {
  const d = (days[day] ||= {}); d[key] = (d[key] || 0) + 1;
  const old = back(day, KEEP); for (const k of Object.keys(days)) if (k <= old) delete days[k];
  return d[key] === 1;
}

/* Activity notes already hold when each item was ticked and how long each session ran */
function digest(logs) {
  const ticks = {}, sessions = [];
  for (const day of Object.keys(logs).sort()) {
    const open = {};
    for (const line of logs[day]) {
      const [time, , action, ...rest] = line.split(' · '), at = /^(\d\d):(\d\d)/.exec(time || '');
      if (!at) continue;
      const min = +at[1] * 60 + +at[2], text = rest.join(' · ');
      if (action === 'daily.check') open[text] = min;
      else if (action === 'daily.uncheck') delete open[text];
      else if (action === 'pomodoro.stop' || action === 'pomodoro.complete') { const m = /(\d+)\/(\d+) min/.exec(text); if (m && +m[1] > 0) sessions.push({ day, ran: +m[1], planned: +m[2] }); }
    }
    const all = Object.entries(open), mins = all.map(([, m]) => m).sort((a, b) => a - b);
    /* everything ticked in one sitting says when the list was filled in, not when things were done */
    if (mins.length >= 3 && mins[Math.floor(mins.length * .85) - 1] - mins[Math.floor(mins.length * .15)] <= 10) continue;
    for (const [name, m] of all) (own(ticks, name) ? ticks[name] : (ticks[name] = [])).push(m); /* a habit may be called “constructor” */
  }
  return { ticks, sessions };
}
/* the part of the day an item is usually ticked in, or null while that is not clear */
function usual(mins = []) {
  if (mins.length < 5) return null;
  const n = {}; mins.forEach((m) => { const p = part(Math.floor(m / 60)); n[p] = (n[p] || 0) + 1; });
  const [p, c] = Object.entries(n).sort((a, b) => b[1] - a[1])[0];
  return c / mins.length >= .7 ? p : null;
}
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

/* every change the evidence supports, strongest first. rates: [{ name, recent, before }] = share of days done, last 14 and the 28 before */
function proposals({ saved, days = {}, seen = { ticks: {}, sessions: [] }, routine = [], rates = [], focusMin = 50, today }) {
  const s = shape(saved), out = [], from = back(today, 21), used = Object.keys(days).filter((d) => d > from && d <= today).sort(), row = (d) => days[d] || {};
  const ended = seen.sessions.filter((x) => x.planned === focusMin).slice(-10), early = ended.filter((x) => x.ran < x.planned);
  if (ended.length >= 6 && early.length / ended.length >= .6) {
    const to = Math.max(10, Math.round(median(early.map((x) => x.ran)) / 5) * 5);
    if (focusMin - to >= 10) out.push({ id: `focus:${to}`, title: `Make ${to} minutes your focus length?`, why: `${early.length} of your last ${ended.length} sessions stopped before ${focusMin} minutes, usually near ${to}.`, set: { focusMin: to } });
  }
  for (const r of rates) if (r.before >= .5 && r.recent <= .2) out.push({ id: `ease:${code(r.name)}`, title: `Make “${r.name}” easier to keep?`, why: `Ticked on ${Math.round(r.recent * 14)} of the last 14 days; it used to be about ${Math.round(r.before * 14)}. A smaller version, other days or a pause all count.`, open: 'periodic' });
  if (used.length >= MIN_DAYS) {
    for (const p of PARTS) {
      const firsts = used.flatMap((d) => Object.keys(row(d)).filter((k) => k.startsWith(`first:${p}=`)).slice(0, 1).map((k) => k.slice(p.length + 7))).filter((x) => own(PLACES, x));
      if (firsts.length < MIN_DAYS) continue;
      const n = {}; firsts.forEach((x) => (n[x] = (n[x] || 0) + 1));
      const [place, c] = Object.entries(n).sort((a, b) => b[1] - a[1])[0];
      if (c / firsts.length >= .7 && place !== (s.start[p] || 'dailies')) out.push({ id: `start:${p}:${place}`, title: `Open Sutra on ${PLACES[place]} in the ${p}?`, why: `You went there first on ${c} of ${firsts.length} ${p}s.`, set: { [`shape.start.${p}`]: place === 'dailies' ? '' : place } });
    }
    const shown = s.right.filter((b) => !s.hidden.includes(b)), hits = (b) => used.filter((d) => row(d)[`block:${b}`]).length, top = shown[0];
    const best = [...shown].sort((a, b) => hits(b) - hits(a))[0];
    if (best && best !== top && hits(best) >= MIN_DAYS && hits(best) >= 2 * hits(top)) out.push({ id: `top:${best}`, title: `Move ${BLOCKS[best]} to the top right?`, why: `You used it on ${hits(best)} of ${used.length} days, ${BLOCKS[top]} on ${hits(top)}.`, set: { 'shape.right': [best, ...s.right.filter((x) => x !== best)] } });
    if (used.length >= 14) for (const b of TOUCHED) if (shown.includes(b) && !hits(b)) out.push({ id: `fold:${b}`, title: `Put ${BLOCKS[b]} away?`, why: `Not used on any of the last ${used.length} days you worked in Sutra. It stays in Shape Sutra.`, set: { 'shape.hidden': [...s.hidden, b] } });
  }
  if (!s.flow) {
    const known = routine.filter((n) => usual(seen.ticks[n]));
    if (known.length >= 3 && known.length / routine.length >= .5) out.push({ id: 'flow', title: 'Group your routine by time of day?', why: `${known.length} of ${routine.length} daily items have a clear usual time.`, set: { 'shape.flow': true } });
  }
  return out;
}
/* one proposal at a time and at most one answered per day; "not now" rests two weeks, "never" stays */
function next(list, { answers = {}, last = '' } = {}, today) {
  if (last === today) return null;
  return list.find((p) => { const a = own(answers, p.id) ? answers[p.id] : null; return !a || (a !== 'never' && a <= today); }) || null;
}
const rest = (today) => back(today, -14);

/* the single next thing, with the reason said out loud. items: { id, kind, at, due, sort, usual, cadence } */
function nextUp(items, { today, minute, now, skip = [] }) {
  const mins = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5), days = (d) => Math.round((Date.parse(today) - Date.parse(d)) / 864e5);
  const timed = (x) => (x.at && (!x.due || x.due === today) ? mins(x.at) : null);
  const rank = (x) => {
    const t = timed(x), late = x.due && x.due < today;
    if (t !== null) return minute - t > 120 ? [1.5, t, `Was set for ${x.at}`] : [t - minute <= 30 ? 0 : 9, t, `${t < minute ? 'Was set' : 'Set'} for ${x.at}`]; /* two hours past, an urgent item goes first */
    if (x.kind === 'task' && x.sort === 'urgent') return [1, late ? 0 : 1, late ? `Urgent, due ${days(x.due) === 1 ? 'yesterday' : days(x.due) + ' days ago'}` : 'Urgent'];
    if (late) return [2, -days(x.due), `Due ${days(x.due) === 1 ? 'yesterday' : days(x.due) + ' days ago'}`];
    if (x.kind !== 'task' && x.usual === now) return [3, 0, `You usually do this in the ${now}`];
    if (x.kind === 'task') return [4, x.sort === 'normal' ? 0 : x.sort === 'planned' ? 1 : 2, 'On today’s list'];
    if (x.usual) return [PARTS.indexOf(x.usual) < PARTS.indexOf(now) ? 5 : 8, 0, `Usually in the ${x.usual}`];
    return x.cadence === 'daily' ? [6, 0, 'Part of today’s routine'] : [7, 0, `Open this ${x.cadence === 'monthly' ? 'month' : 'week'}`];
  };
  const all = items.map((x, i) => ({ x, r: rank(x), i })).sort((a, b) => a.r[0] - b.r[0] || a.r[1] - b.r[1] || a.i - b.i);
  const pick = all.find(({ x }) => !skip.includes(x.id)) || null;
  return pick && { item: pick.x, why: pick.r[2] };
}
module.exports = { PARTS, BLOCKS, PLACES, DAY_ONE, part, shape, note, digest, usual, proposals, next, rest, nextUp };
